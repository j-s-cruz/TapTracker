"use client";

import { useState } from "react";
import type { ListEntry } from "./queries";

/** One open entry: tap the circle to check off, tap the name to edit quantity and note. */
export function OpenEntryRow({
  entry,
  pending,
  onCheckOff,
  onUpdate,
  onRemove,
}: {
  entry: ListEntry;
  pending: boolean;
  onCheckOff: () => void;
  onUpdate: (quantity: number, note: string) => void;
  onRemove: () => void;
}) {
  const [editing, setEditing] = useState(false);
  const [quantity, setQuantity] = useState(entry.quantity);
  const [note, setNote] = useState(entry.note ?? "");

  function startEditing() {
    setQuantity(entry.quantity);
    setNote(entry.note ?? "");
    setEditing(!editing);
  }

  return (
    <li className="border-b border-zinc-100 last:border-0 dark:border-zinc-800">
      <div className="flex items-center gap-1">
        <button
          type="button"
          onClick={onCheckOff}
          disabled={pending}
          aria-label={`Check off ${entry.name}`}
          className="flex size-12 shrink-0 items-center justify-center disabled:opacity-40"
        >
          <span className="size-6 rounded-full border-2 border-zinc-400 dark:border-zinc-500" />
        </button>
        <button
          type="button"
          onClick={startEditing}
          disabled={pending}
          aria-expanded={editing}
          className="flex min-h-12 flex-1 flex-col justify-center py-2 pr-2 text-left disabled:opacity-60"
        >
          <span className="text-base">{entry.name}</span>
          <EntryDetails entry={entry} />
        </button>
      </div>

      {editing && (
        <form
          onSubmit={(event) => {
            event.preventDefault();
            onUpdate(quantity, note);
            setEditing(false);
          }}
          className="flex flex-col gap-3 pb-4 pl-12 pr-2"
        >
          <div className="flex items-center gap-3">
            <span className="text-sm text-zinc-600 dark:text-zinc-400">
              Quantity
            </span>
            <button
              type="button"
              aria-label="Fewer"
              onClick={() => setQuantity((q) => Math.max(1, q - 1))}
              className={stepperClass}
            >
              −
            </button>
            <span className="w-8 text-center tabular-nums" aria-live="polite">
              {quantity}
            </span>
            <button
              type="button"
              aria-label="More"
              onClick={() => setQuantity((q) => Math.min(999, q + 1))}
              className={stepperClass}
            >
              +
            </button>
          </div>
          <input
            value={note}
            onChange={(event) => setNote(event.target.value)}
            placeholder="Note (brand, size…)"
            maxLength={200}
            aria-label={`Note for ${entry.name}`}
            className="rounded-xl border border-zinc-300 bg-white px-3 py-2 text-base outline-none focus:border-brand dark:border-zinc-700 dark:bg-zinc-900"
          />
          <div className="flex gap-2">
            <button
              type="submit"
              className="rounded-xl bg-brand px-4 py-2 font-semibold text-white active:opacity-80"
            >
              Save
            </button>
            <button
              type="button"
              onClick={() => {
                setEditing(false);
                onRemove();
              }}
              className="rounded-xl px-4 py-2 text-red-700 active:bg-red-50 dark:text-red-400 dark:active:bg-red-950"
            >
              Remove
            </button>
          </div>
        </form>
      )}
    </li>
  );
}

/** A check-off from the last 24 hours, with Undo. */
export function RecentEntryRow({
  entry,
  pending,
  onUndo,
}: {
  entry: ListEntry;
  pending: boolean;
  onUndo: () => void;
}) {
  return (
    <li className="flex items-center gap-1 border-b border-zinc-100 last:border-0 dark:border-zinc-800">
      <span className="flex size-12 shrink-0 items-center justify-center">
        <span className="flex size-6 items-center justify-center rounded-full bg-brand text-sm text-white">
          ✓
        </span>
      </span>
      <span className="flex-1 py-2 text-zinc-500 line-through">
        {entry.name}
      </span>
      <button
        type="button"
        onClick={onUndo}
        disabled={pending}
        aria-label={`Undo checking off ${entry.name}`}
        className="min-h-12 px-3 text-sm font-medium text-brand-ink disabled:opacity-40"
      >
        Undo
      </button>
    </li>
  );
}

function EntryDetails({ entry }: { entry: ListEntry }) {
  const parts = [
    entry.quantity > 1 ? `×${entry.quantity}` : null,
    entry.oneOff ? "one-off" : null,
    entry.note,
  ].filter(Boolean);
  if (parts.length === 0) return null;
  return (
    <span className="text-sm text-zinc-500 dark:text-zinc-400">
      {parts.join(" · ")}
    </span>
  );
}

const stepperClass =
  "flex size-10 items-center justify-center rounded-full border border-zinc-300 text-lg active:bg-zinc-100 dark:border-zinc-700 dark:active:bg-zinc-800";
