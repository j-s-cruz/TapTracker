"use client";

import { useState, useTransition, type FormEvent } from "react";
import { tagUrl } from "@taptracker/shared";
import { describeKeyUse } from "./keys";
import type { ShortcutsPageData } from "./queries";
import { SITE_URL } from "./site";
import { createSticker, deleteSticker, moveSticker } from "./sticker-actions";

/**
 * Link stickers to items (ADR 0001, ADR 0006). A sticker's URL is what gets written on it and
 * what its NFC automation sends; changing its item later never needs a rewrite.
 */
export function StickersPanel({ data }: { data: ShortcutsPageData }) {
  const [itemId, setItemId] = useState("");
  const [created, setCreated] = useState<string | null>(null);
  const [copied, setCopied] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function create(event: FormEvent) {
    event.preventDefault();
    setError(null);
    startTransition(async () => {
      const result = await createSticker({ itemId });
      if (!result.ok) {
        setError(result.error);
        return;
      }
      setCreated(result.tagId);
      setItemId("");
    });
  }

  function move(tagId: string, newItemId: string) {
    setError(null);
    startTransition(async () => {
      const result = await moveSticker({ tagId, itemId: newItemId });
      if (!result.ok) setError(result.error);
    });
  }

  function remove(tagId: string) {
    setError(null);
    setConfirming(null);
    startTransition(async () => {
      const result = await deleteSticker({ tagId });
      if (!result.ok) setError(result.error);
      else if (created === tagId) setCreated(null);
    });
  }

  async function copy(url: string) {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(url);
    } catch {
      setError("Couldn't copy. Press and hold the URL to copy it.");
    }
  }

  const newSticker = data.stickers.find((s) => s.tagId === created);

  return (
    <section aria-labelledby="stickers-heading" className="flex flex-col gap-3">
      <h2 id="stickers-heading" className="text-lg font-semibold">
        Stickers
      </h2>
      <p className="text-sm text-zinc-600 dark:text-zinc-400">
        Tap a sticker to put its item on the list. Each sticker holds a web
        address; you can change its item here at any time without rewriting it.
      </p>

      {newSticker && (
        <div
          role="status"
          className="flex flex-col gap-3 rounded-2xl border border-brand bg-brand-soft p-4"
        >
          <p className="font-semibold">New sticker for {newSticker.itemName}</p>
          <code className="block rounded-xl bg-white px-3 py-3 font-mono text-sm break-all select-all dark:bg-zinc-900">
            {tagUrl(SITE_URL, newSticker.tagId)}
          </code>
          <button
            type="button"
            onClick={() => copy(tagUrl(SITE_URL, newSticker.tagId))}
            className="min-h-11 rounded-xl bg-brand px-4 font-semibold text-white active:scale-[0.98]"
          >
            {copied === tagUrl(SITE_URL, newSticker.tagId)
              ? "Copied ✓"
              : "Copy URL"}
          </button>
          <p className="text-sm">
            Write it on a sticker, then set up the sticker’s automation (steps
            below).
          </p>
          <button
            type="button"
            onClick={() => setCreated(null)}
            className="min-h-11 rounded-xl px-4 text-sm font-medium text-brand-ink active:bg-white/50"
          >
            Done
          </button>
        </div>
      )}

      {data.items.length === 0 ? (
        <p className="text-sm text-zinc-500">
          Add an item to your list first, then make a sticker for it here.
        </p>
      ) : (
        <form onSubmit={create} className="flex gap-2">
          <label htmlFor="sticker-item" className="sr-only">
            Item for the new sticker
          </label>
          <select
            id="sticker-item"
            value={itemId}
            onChange={(e) => setItemId(e.target.value)}
            className="min-w-0 flex-1 rounded-2xl border border-zinc-300 bg-white px-4 py-3 text-base outline-none focus:border-brand focus:ring-2 focus:ring-brand/30 dark:border-zinc-700 dark:bg-zinc-900"
          >
            <option value="" disabled>
              Pick an item…
            </option>
            {data.items.map((item) => (
              <option key={item.id} value={item.id}>
                {item.name}
              </option>
            ))}
          </select>
          <button
            type="submit"
            disabled={pending || !itemId}
            className="shrink-0 rounded-2xl bg-brand px-4 font-semibold text-white active:scale-[0.98] disabled:opacity-60"
          >
            Create sticker
          </button>
        </form>
      )}

      {error && (
        <p role="alert" className="text-sm text-red-700 dark:text-red-400">
          {error}
        </p>
      )}

      {data.stickers.length === 0 ? (
        <p className="text-sm text-zinc-500">No stickers yet.</p>
      ) : (
        <ul className="flex flex-col divide-y divide-zinc-200 rounded-2xl border border-zinc-200 dark:divide-zinc-800 dark:border-zinc-800">
          {data.stickers.map((s) => {
            const url = tagUrl(SITE_URL, s.tagId);
            return (
              <li key={s.tagId} className="flex flex-col gap-2 px-4 py-3">
                <div className="flex items-center gap-2">
                  <label htmlFor={`sticker-${s.tagId}`} className="sr-only">
                    Item for sticker {s.tagId}
                  </label>
                  <select
                    id={`sticker-${s.tagId}`}
                    value={s.itemId}
                    disabled={pending}
                    onChange={(e) => move(s.tagId, e.target.value)}
                    className="min-h-11 min-w-0 flex-1 rounded-xl border border-zinc-200 bg-white px-3 font-medium dark:border-zinc-700 dark:bg-zinc-900"
                  >
                    {data.items.map((item) => (
                      <option key={item.id} value={item.id}>
                        {item.name}
                      </option>
                    ))}
                  </select>
                  {confirming === s.tagId ? (
                    <div className="flex shrink-0 gap-1">
                      <button
                        type="button"
                        onClick={() => setConfirming(null)}
                        className="min-h-11 rounded-xl px-3 text-sm active:bg-zinc-100 dark:active:bg-zinc-800"
                      >
                        Keep
                      </button>
                      <button
                        type="button"
                        disabled={pending}
                        onClick={() => remove(s.tagId)}
                        className="min-h-11 rounded-xl bg-red-700 px-3 text-sm font-semibold text-white disabled:opacity-60"
                      >
                        Delete
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirming(s.tagId)}
                      aria-label={`Delete the ${s.itemName} sticker`}
                      className="min-h-11 shrink-0 rounded-xl px-3 text-sm font-medium text-red-700 active:bg-zinc-100 dark:text-red-400 dark:active:bg-zinc-800"
                    >
                      Delete…
                    </button>
                  )}
                </div>
                <div className="flex items-center gap-2">
                  <code className="min-w-0 flex-1 font-mono text-xs break-all text-zinc-600 select-all dark:text-zinc-400">
                    {url}
                  </code>
                  <button
                    type="button"
                    onClick={() => copy(url)}
                    aria-label={`Copy the ${s.itemName} sticker URL`}
                    className="min-h-11 shrink-0 rounded-xl px-3 text-sm font-medium text-brand-ink active:bg-zinc-100 dark:active:bg-zinc-800"
                  >
                    {copied === url ? "Copied ✓" : "Copy"}
                  </button>
                </div>
                <p className="text-xs text-zinc-500">
                  Last tapped {describeKeyUse(s.lastTapAt, data.readAt)}
                </p>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
