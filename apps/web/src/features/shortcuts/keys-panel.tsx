"use client";

import {
  useLayoutEffect,
  useRef,
  useState,
  useTransition,
  type FormEvent,
} from "react";
import { createKey, revokeKey } from "./actions";
import { describeKeyUse } from "./keys";
import type { ShortcutsPageData } from "./queries";

const DEFAULT_NAME = "My iPhone";

/**
 * Create, see and revoke access keys (ADR 0005). A new key is shown once, with a copy button;
 * after that only its first characters are ever shown.
 */
export function KeysPanel({ data }: { data: ShortcutsPageData }) {
  const [name, setName] = useState(DEFAULT_NAME);
  const [newKey, setNewKey] = useState<{ name: string; key: string } | null>(
    null,
  );
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  // Next.js hides this page when you leave it, keeping its state even if someone else signs in
  // (Cache Components). Forget the new key and the typed name, so neither can come back.
  const visit = useRef(0);
  useLayoutEffect(
    () => () => {
      visit.current += 1;
      setNewKey(null);
      setName(DEFAULT_NAME);
    },
    [],
  );

  function create(event: FormEvent) {
    event.preventDefault();
    setError(null);
    const createdDuring = visit.current;
    startTransition(async () => {
      const result = await createKey({ name });
      // Left the page since: the key is in the list, to revoke, but is never shown.
      if (visit.current !== createdDuring) return;
      if (!result.ok) {
        setError(result.error);
        return;
      }
      setCopied(false);
      setNewKey({ name: name.trim(), key: result.key });
    });
  }

  function revoke(keyId: string) {
    setError(null);
    setConfirming(null);
    startTransition(async () => {
      const result = await revokeKey({ keyId });
      if (!result.ok) setError(result.error);
    });
  }

  async function copy(key: string) {
    try {
      await navigator.clipboard.writeText(key);
      setCopied(true);
    } catch {
      setError("Couldn't copy. Press and hold the key to copy it.");
    }
  }

  return (
    <section aria-labelledby="keys-heading" className="flex flex-col gap-3">
      <h2 id="keys-heading" className="text-lg font-semibold">
        Access keys
      </h2>
      <p className="text-sm text-zinc-600 dark:text-zinc-400">
        A key lets a shortcut add items to your list without signing in. It can
        only add, never read or delete.
      </p>

      {newKey && (
        <div
          role="status"
          className="flex flex-col gap-3 rounded-2xl border border-brand bg-brand-soft p-4"
        >
          <p className="font-semibold">Your key for “{newKey.name}”</p>
          <code className="block rounded-xl bg-white px-3 py-3 font-mono text-sm break-all select-all dark:bg-zinc-900">
            {newKey.key}
          </code>
          <button
            type="button"
            onClick={() => copy(newKey.key)}
            className="min-h-11 rounded-xl bg-brand px-4 font-semibold text-white active:scale-[0.98]"
          >
            {copied ? "Copied ✓" : "Copy key"}
          </button>
          <p className="text-sm">
            <strong>This is the only time you’ll see it.</strong> Paste it into
            your shortcut now (step 4 below). Anyone with this key can add to
            your list, so don’t share it. Lost it? Revoke it and make a new one.
          </p>
          <button
            type="button"
            onClick={() => setNewKey(null)}
            className="min-h-11 rounded-xl px-4 text-sm font-medium text-brand-ink active:bg-white/50"
          >
            Done, hide the key
          </button>
        </div>
      )}

      <form onSubmit={create} className="flex gap-2">
        <label htmlFor="key-name" className="sr-only">
          Key name
        </label>
        <input
          id="key-name"
          value={name}
          onChange={(e) => setName(e.target.value)}
          maxLength={50}
          placeholder="Name, e.g. My iPhone"
          className="min-w-0 flex-1 rounded-2xl border border-zinc-300 bg-white px-4 py-3 text-base outline-none focus:border-brand focus:ring-2 focus:ring-brand/30 dark:border-zinc-700 dark:bg-zinc-900"
        />
        <button
          type="submit"
          disabled={pending}
          className="shrink-0 rounded-2xl bg-brand px-4 font-semibold text-white active:scale-[0.98] disabled:opacity-60"
        >
          Create key
        </button>
      </form>

      {error && (
        <p role="alert" className="text-sm text-red-700 dark:text-red-400">
          {error}
        </p>
      )}

      {data.keys.length === 0 ? (
        <p className="text-sm text-zinc-500">No keys yet.</p>
      ) : (
        <ul className="flex flex-col divide-y divide-zinc-200 rounded-2xl border border-zinc-200 dark:divide-zinc-800 dark:border-zinc-800">
          {data.keys.map((k) => (
            <li key={k.id} className="flex items-center gap-3 px-4 py-3">
              <div className="min-w-0 flex-1">
                <p className="truncate font-medium">{k.name}</p>
                <p className="text-sm text-zinc-500">
                  <span className="font-mono">tt_{k.prefix}…</span> · made{" "}
                  {describeKeyUse(k.createdAt, data.readAt)} · used{" "}
                  {describeKeyUse(k.lastUsedAt, data.readAt)}
                </p>
              </div>
              {confirming === k.id ? (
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
                    onClick={() => revoke(k.id)}
                    className="min-h-11 rounded-xl bg-red-700 px-3 text-sm font-semibold text-white disabled:opacity-60"
                  >
                    Revoke
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirming(k.id)}
                  aria-label={`Revoke ${k.name}`}
                  className="min-h-11 shrink-0 rounded-xl px-3 text-sm font-medium text-red-700 active:bg-zinc-100 dark:text-red-400 dark:active:bg-zinc-800"
                >
                  Revoke…
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
