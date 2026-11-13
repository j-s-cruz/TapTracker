"use client";

import { useState } from "react";
import { findExactItem, suggestItems, type ItemRef } from "./suggestions";

export type AddRequest = { itemId?: string; name: string; oneOff?: boolean };

/**
 * The "Add item…" box. Suggestions come from the household's items as you type; Enter adds
 * the exact match if there is one, otherwise a new tracked item. "One-off" adds free text
 * that is never tracked.
 */
export function AddItemBox({
  items,
  openItemIds,
  onAdd,
}: {
  items: ItemRef[];
  openItemIds: ReadonlySet<string>;
  onAdd: (request: AddRequest) => void;
}) {
  const [query, setQuery] = useState("");
  const typed = query.trim();
  const suggestions = suggestItems(query, items, openItemIds);
  const exact = typed ? findExactItem(typed, items) : undefined;

  function add(request: AddRequest) {
    onAdd(request);
    setQuery("");
  }

  function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!typed) return;
    add(exact ? { itemId: exact.id, name: exact.name } : { name: typed });
  }

  return (
    <div className="relative">
      <form onSubmit={submit} role="search">
        <label htmlFor="add-item" className="sr-only">
          Add item
        </label>
        <input
          id="add-item"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          onKeyDown={(event) => event.key === "Escape" && setQuery("")}
          placeholder="Add item…"
          autoComplete="off"
          autoCapitalize="sentences"
          enterKeyHint="done"
          maxLength={200}
          className="w-full rounded-2xl border border-zinc-300 bg-white px-4 py-3.5 text-base outline-none focus:border-brand focus:ring-2 focus:ring-brand/30 dark:border-zinc-700 dark:bg-zinc-900"
        />
      </form>

      {typed && (
        <ul className="absolute inset-x-0 top-full z-10 mt-2 overflow-hidden rounded-2xl border border-zinc-200 bg-white shadow-lg dark:border-zinc-700 dark:bg-zinc-900">
          {suggestions.map((s) => (
            <li key={s.id}>
              <button
                type="button"
                disabled={s.onList}
                onClick={() => add({ itemId: s.id, name: s.name })}
                className="flex min-h-12 w-full items-center justify-between gap-3 px-4 text-left active:bg-zinc-100 disabled:text-zinc-400 dark:active:bg-zinc-800"
              >
                <span className="truncate">{s.name}</span>
                <span className="shrink-0 text-sm text-brand-ink">
                  {s.onList ? "on list" : "Add"}
                </span>
              </button>
            </li>
          ))}
          {!exact && (
            <li className="flex border-t border-zinc-200 dark:border-zinc-700">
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
            </li>
          )}
        </ul>
      )}
    </div>
  );
}
