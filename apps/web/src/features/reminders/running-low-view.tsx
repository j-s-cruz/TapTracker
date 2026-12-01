"use client";

import { useRouter } from "next/navigation";
import {
  useCallback,
  useLayoutEffect,
  useOptimistic,
  useRef,
  useState,
  useTransition,
} from "react";
import { Toast, type ToastState } from "@/features/add/toast";
import { ItemDetails, TimeZoneLink } from "@/features/items/items-view";
import {
  addToList,
  removeEntry,
  type ActionResult,
  type AddResult,
} from "@/features/list/actions";
import type { RunningLow } from "./load";

/**
 * Items that may run low soon (ADR 0008). Nothing is added unless the person taps + for that
 * item, and a message confirms each one, with Undo. An added item leaves the page, because it's
 * on the list. Give this a `key` of the user's id, so nothing carries over to another user.
 */
export function RunningLowView({ data }: { data: RunningLow }) {
  const router = useRouter();
  const [toast, setToast] = useState<ToastState | null>(null);
  const toastCount = useRef(0);
  const [pending, startTransition] = useTransition();
  const [items, removeOptimistically] = useOptimistic(
    data.items,
    (current, itemId: string) => current.filter((i) => i.itemId !== itemId),
  );
  const dismissToast = useCallback(() => setToast(null), []);

  // Next.js hides this page when you leave it, keeping its state (Cache Components). Forget the
  // message and its Undo, and ignore any result that arrives after leaving.
  const visit = useRef(0);
  useLayoutEffect(
    () => () => {
      visit.current += 1;
      setToast(null);
    },
    [],
  );

  function show(
    message: string,
    tone: ToastState["tone"],
    action?: ToastState["action"],
  ) {
    toastCount.current += 1;
    setToast({ id: toastCount.current, message, tone, action });
  }

  function add(itemId: string, name: string) {
    setToast(null);
    const addedDuring = visit.current;
    startTransition(async () => {
      removeOptimistically(itemId);
      let result: AddResult;
      try {
        result = await addToList({
          householdId: data.householdId,
          itemId,
          name,
        });
      } catch {
        // Offline, or the server failed. It may still have been added. Don't refresh here:
        // offline, Next.js reloads the whole page instead, which loses this message.
        if (visit.current === addedDuring) {
          show(
            `Couldn't confirm that ${name} was added. Check your connection and your list.`,
            "error",
          );
        }
        return;
      }
      if (visit.current !== addedDuring) return;
      if (!result.ok) {
        show(result.error, "error");
        // It may be on the list already, so check what's running low again.
        router.refresh();
        return;
      }
      const { entryId } = result;
      show(`${name} added`, "success", {
        label: "Undo",
        run: () => undo(entryId, name),
      });
    });
  }

  function undo(entryId: string, name: string) {
    setToast(null);
    const undoneDuring = visit.current;
    startTransition(async () => {
      let result: ActionResult;
      try {
        result = await removeEntry({ entryId });
      } catch {
        result = {
          ok: false,
          error: `Couldn't confirm that ${name} was removed. Check your connection and your list.`,
        };
      }
      if (visit.current !== undoneDuring) return;
      show(
        result.ok ? `${name} removed` : result.error,
        result.ok ? "success" : "error",
      );
    });
  }

  return (
    <div className="flex flex-col gap-4 pb-20">
      <div className="flex flex-col gap-1 text-sm text-zinc-600 dark:text-zinc-400">
        {/* Says which day, in case the page stays open overnight. */}
        <p>Estimates from past check-offs, as of {data.asOf}</p>
        <TimeZoneLink note={data.timeZoneNote} />
      </div>

      {items.length === 0 ? (
        <p className="py-8 text-center text-zinc-500">
          Nothing is predicted to run low right now. Items need check-offs on 3
          different days first.
        </p>
      ) : (
        <ul aria-label="Running low">
          {items.map((item) => (
            <li
              key={item.itemId}
              className="flex items-center gap-2 border-b border-zinc-100 py-3 last:border-0 dark:border-zinc-800"
            >
              <ItemDetails item={item} />
              <button
                type="button"
                onClick={() => add(item.itemId, item.name)}
                disabled={pending}
                aria-label={`Add ${item.name}`}
                className="flex size-12 shrink-0 items-center justify-center disabled:opacity-40"
              >
                <span className="flex size-8 items-center justify-center rounded-full bg-brand text-xl leading-none text-white">
                  +
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}

      <Toast toast={toast} onDismiss={dismissToast} />
    </div>
  );
}
