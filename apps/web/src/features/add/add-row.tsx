"use client";

import { useRef, useState } from "react";

const HIDE_WIDTH = 88;

/**
 * One row on the Add screen. ➕ adds it at once (quantity 1); tapping the name opens quantity
 * and note first. Rows in Recent/Frequent can be swiped left to reveal Hide (on devices with a
 * mouse, a ⋯ button does the same).
 */
export function AddRow({
  name,
  detail,
  onList,
  pending,
  onQuickAdd,
  onAddWithDetails,
  onHide,
}: {
  name: string;
  detail: string | null;
  onList: boolean;
  pending: boolean;
  onQuickAdd: () => void;
  onAddWithDetails: (quantity: number, note: string) => void;
  /** Set for Recent/Frequent rows; enables swipe-to-hide. */
  onHide?: () => void;
}) {
  const [expanded, setExpanded] = useState(false);
  const [quantity, setQuantity] = useState(1);
  const [note, setNote] = useState("");
  const [offset, setOffset] = useState(0);
  const start = useRef<{ x: number; y: number; base: number } | null>(null);

  function onPointerDown(event: React.PointerEvent) {
    if (!onHide || event.pointerType === "mouse") return;
    start.current = { x: event.clientX, y: event.clientY, base: offset };
  }
  function onPointerMove(event: React.PointerEvent) {
    const s = start.current;
    if (!s) return;
    const dx = event.clientX - s.x;
    // Vertical scrolling wins: only track mostly-horizontal drags.
    if (Math.abs(event.clientY - s.y) > Math.abs(dx)) return;
    setOffset(Math.max(-HIDE_WIDTH, Math.min(0, s.base + dx)));
  }
  function onPointerUp() {
    if (!start.current) return;
    start.current = null;
    setOffset((o) => (o < -HIDE_WIDTH / 2 ? -HIDE_WIDTH : 0));
  }

  const revealed = offset !== 0;

  return (
    <li className="relative overflow-hidden border-b border-zinc-100 last:border-0 dark:border-zinc-800">
      {onHide && (
        <button
          type="button"
          onClick={() => {
            setOffset(0);
            onHide();
          }}
          tabIndex={revealed ? 0 : -1}
          aria-hidden={!revealed}
          className="absolute inset-y-0 right-0 flex items-center justify-center bg-zinc-700 font-medium text-white"
          style={{ width: HIDE_WIDTH }}
        >
          Hide
        </button>
      )}

      <div
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        className="relative bg-background transition-transform duration-150 [touch-action:pan-y]"
        style={{ transform: `translateX(${offset}px)` }}
      >
        <div className="flex items-center">
          <button
            type="button"
            onClick={() => (revealed ? setOffset(0) : setExpanded(!expanded))}
            aria-expanded={expanded}
            className="flex min-h-14 flex-1 flex-col justify-center py-2 pl-1 text-left"
          >
            <span className="text-base">{name}</span>
            {detail && (
              <span className="text-sm text-zinc-500 dark:text-zinc-400">
                {detail}
              </span>
            )}
          </button>

          {onHide && (
            <button
              type="button"
              onClick={() => setOffset(revealed ? 0 : -HIDE_WIDTH)}
              aria-label={`More options for ${name}`}
              className="hidden size-10 items-center justify-center rounded-full text-zinc-500 [@media(hover:hover)]:flex"
            >
              ⋯
            </button>
          )}

          {onList ? (
            <span className="flex h-12 shrink-0 items-center px-3 text-sm text-brand-ink">
              On list ✓
            </span>
          ) : (
            <button
              type="button"
              onClick={onQuickAdd}
              disabled={pending}
              aria-label={`Add ${name}`}
              className="flex size-12 shrink-0 items-center justify-center disabled:opacity-40"
            >
              <span className="flex size-8 items-center justify-center rounded-full bg-brand text-xl leading-none text-white">
                +
              </span>
            </button>
          )}
        </div>

        {expanded && !onList && (
          <form
            onSubmit={(event) => {
              event.preventDefault();
              onAddWithDetails(quantity, note);
              setExpanded(false);
              setQuantity(1);
              setNote("");
            }}
            className="flex flex-col gap-3 pb-4 pl-1 pr-2"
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
              <span className="w-8 text-center tabular-nums">{quantity}</span>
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
              aria-label={`Note for ${name}`}
              className="rounded-xl border border-zinc-300 bg-white px-3 py-2 text-base outline-none focus:border-brand dark:border-zinc-700 dark:bg-zinc-900"
            />
            <button
              type="submit"
              disabled={pending}
              className="self-start rounded-xl bg-brand px-4 py-2 font-semibold text-white active:opacity-80 disabled:opacity-60"
            >
              Add to list
            </button>
          </form>
        )}
      </div>
    </li>
  );
}

const stepperClass =
  "flex size-10 items-center justify-center rounded-full border border-zinc-300 text-lg active:bg-zinc-100 dark:border-zinc-700 dark:active:bg-zinc-800";
