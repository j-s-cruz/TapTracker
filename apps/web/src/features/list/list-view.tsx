"use client";

import { useOptimistic, useState, useTransition } from "react";
import {
  addToList,
  checkOff,
  removeEntry,
  undoCheckOff,
  updateEntry,
  type ActionResult,
} from "./actions";
import { AddItemBox, type AddRequest } from "./add-item-box";
import { OpenEntryRow, RecentEntryRow } from "./entry-row";
import type { ListEntry, ListPageData } from "./queries";
import { findExactItem } from "./suggestions";

type Lists = { open: ListEntry[]; recent: ListEntry[] };

type Change =
  | { kind: "add"; entry: ListEntry }
  | { kind: "check"; id: string }
  | { kind: "uncheck"; id: string }
  | { kind: "remove"; id: string }
  | { kind: "update"; id: string; quantity: number; note: string | null };

/** Apply a change locally, before the server confirms it (useOptimistic). */
function applyChange(lists: Lists, change: Change): Lists {
  switch (change.kind) {
    case "add":
      return { ...lists, open: [change.entry, ...lists.open] };
    case "check": {
      const entry = lists.open.find((e) => e.id === change.id);
      if (!entry) return lists;
      return {
        open: lists.open.filter((e) => e.id !== change.id),
        recent: [
          { ...entry, checkedOffAt: new Date().toISOString() },
          ...lists.recent,
        ],
      };
    }
    case "uncheck": {
      const entry = lists.recent.find((e) => e.id === change.id);
      if (!entry) return lists;
      return {
        open: [{ ...entry, checkedOffAt: null }, ...lists.open],
        recent: lists.recent.filter((e) => e.id !== change.id),
      };
    }
    case "remove":
      return {
        ...lists,
        open: lists.open.filter((e) => e.id !== change.id),
      };
    case "update":
      return {
        ...lists,
        open: lists.open.map((e) =>
          e.id === change.id
            ? { ...e, quantity: change.quantity, note: change.note }
            : e,
        ),
      };
  }
}

/**
 * The grocery list. Every tap shows its result at once (optimistic); the Server Action then
 * saves it and refreshes the page with the real data. If it fails, the change rolls back and
 * the reason shows at the top.
 */
export function ListView({ data }: { data: ListPageData }) {
  const [lists, applyOptimistic] = useOptimistic<Lists, Change>(
    { open: data.open, recent: data.recent },
    applyChange,
  );
  const [error, setError] = useState<string | null>(null);
  const [, startTransition] = useTransition();

  const openItemIds = new Set(
    lists.open.flatMap((e) => (e.itemId ? [e.itemId] : [])),
  );

  function run(change: Change, save: () => Promise<ActionResult>) {
    setError(null);
    startTransition(async () => {
      applyOptimistic(change);
      const result = await save();
      if (!result.ok) setError(result.error);
    });
  }

  function add(request: AddRequest) {
    const known = request.itemId
      ? data.items.find((i) => i.id === request.itemId)
      : request.oneOff
        ? undefined
        : findExactItem(request.name, data.items);
    if (known && openItemIds.has(known.id)) {
      setError(`${known.name} is already on your list.`);
      return;
    }
    const entry: ListEntry = {
      id: `pending-${crypto.randomUUID()}`,
      itemId: known?.id ?? null,
      name: known?.name ?? request.name.trim(),
      oneOff: Boolean(request.oneOff),
      quantity: 1,
      note: null,
      checkedOffAt: null,
    };
    run({ kind: "add", entry }, () =>
      addToList({
        householdId: data.household.id,
        itemId: known?.id,
        name: request.name,
        oneOff: request.oneOff,
      }),
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <AddItemBox items={data.items} openItemIds={openItemIds} onAdd={add} />

      <p
        role="alert"
        aria-live="assertive"
        className={
          error
            ? "rounded-xl bg-red-50 px-4 py-3 text-sm text-red-800 dark:bg-red-950 dark:text-red-200"
            : "sr-only"
        }
      >
        {error}
      </p>

      {lists.open.length === 0 ? (
        <p className="py-8 text-center text-zinc-500">
          Your list is empty. Add what you need above.
        </p>
      ) : (
        <ul aria-label="Grocery list">
          {lists.open.map((entry) => {
            const pending = entry.id.startsWith("pending-");
            return (
              <OpenEntryRow
                key={entry.id}
                entry={entry}
                pending={pending}
                onCheckOff={() =>
                  run({ kind: "check", id: entry.id }, () =>
                    checkOff({ entryId: entry.id }),
                  )
                }
                onUpdate={(quantity, note) =>
                  run(
                    {
                      kind: "update",
                      id: entry.id,
                      quantity,
                      note: note.trim() || null,
                    },
                    () => updateEntry({ entryId: entry.id, quantity, note }),
                  )
                }
                onRemove={() =>
                  run({ kind: "remove", id: entry.id }, () =>
                    removeEntry({ entryId: entry.id }),
                  )
                }
              />
            );
          })}
        </ul>
      )}

      {lists.recent.length > 0 && (
        <details open className="group">
          <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between text-sm font-medium text-zinc-500">
            Checked off recently ({lists.recent.length})
            <span className="transition-transform group-open:rotate-180">
              ▾
            </span>
          </summary>
          <ul aria-label="Checked off recently">
            {lists.recent.map((entry) => (
              <RecentEntryRow
                key={entry.id}
                entry={entry}
                pending={entry.id.startsWith("pending-")}
                onUndo={() =>
                  run({ kind: "uncheck", id: entry.id }, () =>
                    undoCheckOff({ entryId: entry.id, name: entry.name }),
                  )
                }
              />
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}
