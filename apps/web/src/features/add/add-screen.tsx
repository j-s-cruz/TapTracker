"use client";

import Link from "next/link";
import {
  useCallback,
  useOptimistic,
  useRef,
  useState,
  useTransition,
} from "react";
import {
  addToList,
  removeEntry,
  setItemHidden,
  type AddResult,
} from "@/features/list/actions";
import { findExactItem, suggestItems } from "@/features/list/suggestions";
import { AddRow } from "./add-row";
import {
  buildFrequent,
  buildRecent,
  describeFrequency,
  describeLastUsed,
} from "./history";
import type { AddScreenData } from "./queries";
import { Toast, type ToastState } from "./toast";

type Tab = "recent" | "frequent";

type Change =
  | { kind: "add"; itemId: string }
  | { kind: "unadd"; itemId: string }
  | { kind: "hide"; itemId: string };

type Local = { onList: ReadonlySet<string>; hidden: ReadonlySet<string> };

function applyChange(state: Local, change: Change): Local {
  const onList = new Set(state.onList);
  const hidden = new Set(state.hidden);
  if (change.kind === "add") {
    onList.add(change.itemId);
    hidden.delete(change.itemId);
  }
  if (change.kind === "unadd") onList.delete(change.itemId);
  if (change.kind === "hide") hidden.add(change.itemId);
  return { onList, hidden };
}

/**
 * The Add screen (M1 task 4b), modeled on MyFitnessPal's mobile logging: your Recent and
 * Frequent items show before you type, ➕ adds in one tap and you stay here to keep adding,
 * and a toast confirms with Undo.
 */
export function AddScreen({ data }: { data: AddScreenData }) {
  const [query, setQuery] = useState("");
  const [tab, setTab] = useState<Tab>("recent");
  const [toast, setToast] = useState<ToastState | null>(null);
  const now = data.readAt;
  const toastCount = useRef(0);
  const [pending, startTransition] = useTransition();
  const [local, applyOptimistic] = useOptimistic<Local, Change>(
    {
      onList: new Set(data.openItemIds),
      hidden: new Set(
        data.history.filter((h) => h.hiddenAt).map((h) => h.itemId),
      ),
    },
    applyChange,
  );
  const dismissToast = useCallback(() => setToast(null), []);

  const history = data.history.map((h) =>
    local.hidden.has(h.itemId) && !h.hiddenAt
      ? { ...h, hiddenAt: "hidden" }
      : !local.hidden.has(h.itemId) && h.hiddenAt
        ? { ...h, hiddenAt: null }
        : h,
  );
  const popularity = new Map(history.map((h) => [h.itemId, h.timesBought90d]));
  const byId = new Map(history.map((h) => [h.itemId, h]));
  const typed = query.trim();

  function show(
    message: string,
    tone: ToastState["tone"],
    action?: ToastState["action"],
  ) {
    toastCount.current += 1;
    setToast({ id: toastCount.current, message, tone, action });
  }

  function add(
    request: { itemId?: string; name: string; oneOff?: boolean },
    details?: { quantity: number; note: string },
  ) {
    const exact =
      request.itemId || request.oneOff
        ? undefined
        : findExactItem(request.name, data.items);
    const itemId = request.itemId ?? exact?.id;
    const name = exact?.name ?? request.name.trim();
    if (itemId && local.onList.has(itemId)) {
      show(`${name} is already on your list.`, "error");
      return;
    }
    startTransition(async () => {
      if (itemId) applyOptimistic({ kind: "add", itemId });
      const result: AddResult = await addToList({
        householdId: data.household.id,
        itemId,
        name: request.name,
        oneOff: request.oneOff,
        quantity: details?.quantity,
        note: details?.note,
      });
      if (!result.ok) {
        show(result.error, "error");
        return;
      }
      if (!itemId) setQuery("");
      show(`${name} added`, "success", {
        label: "Undo",
        run: () => undo(result.entryId, name, itemId),
      });
    });
  }

  function undo(entryId: string, name: string, itemId: string | undefined) {
    setToast(null);
    startTransition(async () => {
      if (itemId) applyOptimistic({ kind: "unadd", itemId });
      const result = await removeEntry({ entryId });
      show(
        result.ok ? `${name} removed` : result.error,
        result.ok ? "success" : "error",
      );
    });
  }

  function hide(itemId: string, name: string) {
    startTransition(async () => {
      applyOptimistic({ kind: "hide", itemId });
      const result = await setItemHidden({ itemId, hidden: true });
      if (!result.ok) {
        show(result.error, "error");
        return;
      }
      show(`${name} hidden from Recent, Frequent and Running low`, "success", {
        label: "Undo",
        run: () => {
          setToast(null);
          startTransition(async () => {
            await setItemHidden({ itemId, hidden: false });
          });
        },
      });
    });
  }

  const rows = typed
    ? suggestItems(query, data.items, local.onList, 20, popularity).map(
        (s) => ({
          itemId: s.id,
          name: s.name,
          detail: byId.get(s.id)
            ? describeLastUsed(byId.get(s.id)!, now)
            : null,
          hideable: false,
        }),
      )
    : (tab === "recent" ? buildRecent(history) : buildFrequent(history)).map(
        (h) => ({
          itemId: h.itemId,
          name: h.name,
          detail:
            tab === "recent" ? describeLastUsed(h, now) : describeFrequency(h),
          hideable: true,
        }),
      );
  const exact = typed ? findExactItem(typed, data.items) : undefined;

  return (
    <div className="flex flex-col gap-3">
      <form
        role="search"
        onSubmit={(event) => {
          event.preventDefault();
          if (!typed) return;
          add(exact ? { itemId: exact.id, name: exact.name } : { name: typed });
        }}
        className="flex items-center gap-2"
      >
        <Link
          href="/"
          aria-label="Close"
          className="flex size-11 shrink-0 items-center justify-center rounded-full text-2xl text-zinc-600 active:bg-zinc-100 dark:text-zinc-400 dark:active:bg-zinc-800"
        >
          ✕
        </Link>
        <label htmlFor="add-search" className="sr-only">
          Search or add an item
        </label>
        <input
          id="add-search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Search or add an item…"
          autoFocus
          autoComplete="off"
          autoCapitalize="sentences"
          enterKeyHint="done"
          maxLength={200}
          className="min-w-0 flex-1 rounded-2xl border border-zinc-300 bg-white px-4 py-3 text-base outline-none focus:border-brand focus:ring-2 focus:ring-brand/30 dark:border-zinc-700 dark:bg-zinc-900"
        />
      </form>

      {!typed && (
        <div
          role="tablist"
          aria-label="Your items"
          className="grid grid-cols-2 rounded-xl bg-zinc-100 p-1 text-sm font-medium dark:bg-zinc-800"
        >
          {(["recent", "frequent"] as const).map((t) => (
            <button
              key={t}
              type="button"
              role="tab"
              aria-selected={tab === t}
              onClick={() => setTab(t)}
              aria-label={t === "recent" ? "Recent" : "Frequent"}
              className={`min-h-10 rounded-lg capitalize ${
                tab === t
                  ? "bg-white shadow-sm dark:bg-zinc-900"
                  : "text-zinc-500"
              }`}
            >
              {t}
            </button>
          ))}
        </div>
      )}

      {rows.length > 0 && (
        <ul
          aria-label={
            typed
              ? "Matching items"
              : tab === "recent"
                ? "Recent items"
                : "Frequent items"
          }
        >
          {rows.map((row) => (
            <AddRow
              key={row.itemId}
              name={row.name}
              detail={row.detail}
              onList={local.onList.has(row.itemId)}
              pending={pending}
              onQuickAdd={() => add({ itemId: row.itemId, name: row.name })}
              onAddWithDetails={(quantity, note) =>
                add({ itemId: row.itemId, name: row.name }, { quantity, note })
              }
              onHide={
                row.hideable ? () => hide(row.itemId, row.name) : undefined
              }
            />
          ))}
        </ul>
      )}

      {typed && !exact && (
        <div className="flex overflow-hidden rounded-2xl border border-zinc-200 dark:border-zinc-700">
          <button
            type="button"
            onClick={() => add({ name: typed })}
            className="min-h-12 flex-1 truncate px-4 text-left font-medium text-brand-ink active:bg-zinc-100 dark:active:bg-zinc-800"
          >
            + Add “{typed}”
          </button>
          <button
            type="button"
            onClick={() => add({ name: typed, oneOff: true })}
            className="min-h-12 shrink-0 border-l border-zinc-200 px-4 text-sm text-zinc-600 active:bg-zinc-100 dark:border-zinc-700 dark:text-zinc-400 dark:active:bg-zinc-800"
          >
            One-off
          </button>
        </div>
      )}

      {!typed && rows.length === 0 && (
        <p className="py-8 text-center text-sm text-zinc-500">
          {tab === "recent"
            ? "Items you add or buy show up here."
            : "Items you buy at least twice in 90 days show up here."}
        </p>
      )}

      <Toast toast={toast} onDismiss={dismissToast} />
    </div>
  );
}
