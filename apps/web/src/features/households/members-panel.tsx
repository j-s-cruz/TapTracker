"use client";

import { useLayoutEffect, useRef, useState, useTransition } from "react";
import { describeExpiry } from "./invites";
import {
  createInvite,
  leaveHousehold,
  removeMember,
  revokeInvite,
} from "./members-actions";
import type { MembersData } from "./members-queries";

/**
 * The household's people (ADR 0010): who's in it, with Remove for the owner and Leave for
 * members, and invite links. A new link is shown once, with Copy; afterwards only that an
 * invite is open, and when it expires.
 */
export function MembersPanel({ data }: { data: MembersData }) {
  const [newLink, setNewLink] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // What's waiting for a second tap: a member's id, an invite's id, or "leave".
  const [confirming, setConfirming] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  // Next.js hides this page when you leave it, keeping its state (Cache Components). Forget the
  // new link and any message, so neither comes back on the next visit. The page also gives this
  // panel a key per person, so nobody else ever sees them.
  const visit = useRef(0);
  useLayoutEffect(
    () => () => {
      visit.current += 1;
      setNewLink(null);
      setCopied(false);
      setError(null);
      setConfirming(null);
    },
    [],
  );

  function run(
    action: () => Promise<{ ok: true } | { ok: false; error: string }>,
    onDone?: () => void,
  ) {
    setError(null);
    setConfirming(null);
    const during = visit.current;
    startTransition(async () => {
      let result: { ok: true } | { ok: false; error: string };
      try {
        result = await action();
      } catch {
        result = {
          ok: false,
          error:
            "Couldn't reach TapTracker. Check your connection and try again.",
        };
      }
      if (visit.current !== during) return;
      if (!result.ok) setError(result.error);
      else onDone?.();
    });
  }

  function invite() {
    setError(null);
    setConfirming(null);
    const during = visit.current;
    startTransition(async () => {
      let result: Awaited<ReturnType<typeof createInvite>>;
      try {
        result = await createInvite();
      } catch {
        result = {
          ok: false,
          error:
            "Couldn't reach TapTracker. Check your connection and try again.",
        };
      }
      // Left the page since: the invite is in the list, to cancel, but its link is never shown.
      if (visit.current !== during) return;
      if (!result.ok) {
        setError(result.error);
        return;
      }
      setCopied(false);
      setNewLink(result.link);
    });
  }

  async function copy(link: string) {
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
    } catch {
      setError("Couldn't copy. Press and hold the link to copy it.");
    }
  }

  const emailOf = (userId: string | null) =>
    data.members.find((m) => m.userId === userId);

  return (
    <section aria-labelledby="members-heading" className="flex flex-col gap-3">
      <h2 id="members-heading" className="text-lg font-semibold">
        People
      </h2>
      <p className="text-sm text-zinc-600 dark:text-zinc-400">
        Everyone here shares one list and sees each other&apos;s email address.
      </p>

      <ul className="flex flex-col divide-y divide-zinc-200 rounded-2xl border border-zinc-200 dark:divide-zinc-800 dark:border-zinc-800">
        {data.members.map((m) => (
          <li key={m.userId} className="flex items-center gap-3 px-4 py-3">
            <div className="min-w-0 flex-1">
              <p className="truncate font-medium">{m.email}</p>
              <p className="text-sm text-zinc-500">
                {m.role === "owner" ? "Owner" : "Member"}
                {m.isYou && " · you"}
              </p>
            </div>
            {data.youOwn && !m.isYou && (
              <ConfirmButton
                label="Remove…"
                ariaLabel={`Remove ${m.email}`}
                confirmLabel="Remove"
                confirming={confirming === m.userId}
                pending={pending}
                onAsk={() => setConfirming(m.userId)}
                onCancel={() => setConfirming(null)}
                onConfirm={() => run(() => removeMember({ userId: m.userId }))}
              />
            )}
            {!data.youOwn && m.isYou && (
              <ConfirmButton
                label="Leave…"
                ariaLabel="Leave this household"
                confirmLabel="Leave"
                confirming={confirming === "leave"}
                pending={pending}
                onAsk={() => setConfirming("leave")}
                onCancel={() => setConfirming(null)}
                onConfirm={() => run(leaveHousehold)}
              />
            )}
          </li>
        ))}
      </ul>
      {confirming === "leave" && (
        <p className="text-sm text-zinc-600 dark:text-zinc-400">
          You&apos;ll stop seeing this list and get a new, empty one of your
          own.
        </p>
      )}
      {confirming && confirming !== "leave" && emailOf(confirming) && (
        <p className="text-sm text-zinc-600 dark:text-zinc-400">
          They&apos;ll stop seeing this list and get a new, empty one of their
          own.
        </p>
      )}

      {newLink && (
        <div
          role="status"
          className="flex flex-col gap-3 rounded-2xl border border-brand bg-brand-soft p-4"
        >
          <p className="font-semibold">Your invite link</p>
          <code className="block rounded-xl bg-white px-3 py-3 font-mono text-sm break-all select-all dark:bg-zinc-900">
            {newLink}
          </code>
          <button
            type="button"
            onClick={() => copy(newLink)}
            className="min-h-11 rounded-xl bg-brand px-4 font-semibold text-white active:scale-[0.98]"
          >
            {copied ? "Copied ✓" : "Copy link"}
          </button>
          <p className="text-sm">
            <strong>This is the only time you&apos;ll see it.</strong> Send it
            to one person. It works once, for 7 days. Anyone who opens it can
            ask to join, so send it only to them.
          </p>
          <button
            type="button"
            onClick={() => setNewLink(null)}
            className="min-h-11 rounded-xl px-4 text-sm font-medium text-brand-ink active:bg-white/50"
          >
            Done, hide the link
          </button>
        </div>
      )}

      <button
        type="button"
        onClick={invite}
        disabled={pending}
        className="min-h-12 rounded-2xl bg-brand px-4 font-semibold text-white active:scale-[0.98] disabled:opacity-60"
      >
        Invite someone
      </button>

      {error && (
        <p role="alert" className="text-sm text-red-700 dark:text-red-400">
          {error}
        </p>
      )}

      {data.invites.length > 0 && (
        <>
          <h3 className="pt-2 font-semibold">Open invites</h3>
          <ul className="flex flex-col divide-y divide-zinc-200 rounded-2xl border border-zinc-200 dark:divide-zinc-800 dark:border-zinc-800">
            {data.invites.map((i) => {
              const by = emailOf(i.createdBy);
              return (
                <li key={i.id} className="flex items-center gap-3 px-4 py-3">
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-medium">
                      {by?.isYou
                        ? "Made by you"
                        : `Made by ${by?.email ?? "someone"}`}
                    </p>
                    <p className="text-sm text-zinc-500">
                      Not used yet · {describeExpiry(i.expiresAt, data.readAt)}
                    </p>
                  </div>
                  <ConfirmButton
                    label="Cancel…"
                    ariaLabel="Cancel this invite"
                    confirmLabel="Cancel invite"
                    cancelLabel="Keep"
                    confirming={confirming === i.id}
                    pending={pending}
                    onAsk={() => setConfirming(i.id)}
                    onCancel={() => setConfirming(null)}
                    onConfirm={() =>
                      run(
                        () => revokeInvite({ inviteId: i.id }),
                        // The new link may be this invite's: never leave a dead link on show.
                        () => setNewLink(null),
                      )
                    }
                  />
                </li>
              );
            })}
          </ul>
        </>
      )}
    </section>
  );
}

function ConfirmButton({
  label,
  ariaLabel,
  confirmLabel,
  cancelLabel = "Keep",
  confirming,
  pending,
  onAsk,
  onCancel,
  onConfirm,
}: {
  label: string;
  ariaLabel: string;
  confirmLabel: string;
  cancelLabel?: string;
  confirming: boolean;
  pending: boolean;
  onAsk: () => void;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  if (confirming) {
    return (
      <div className="flex shrink-0 gap-1">
        <button
          type="button"
          onClick={onCancel}
          className="min-h-11 rounded-xl px-3 text-sm active:bg-zinc-100 dark:active:bg-zinc-800"
        >
          {cancelLabel}
        </button>
        <button
          type="button"
          disabled={pending}
          onClick={onConfirm}
          className="min-h-11 rounded-xl bg-red-700 px-3 text-sm font-semibold text-white disabled:opacity-60"
        >
          {confirmLabel}
        </button>
      </div>
    );
  }
  return (
    <button
      type="button"
      onClick={onAsk}
      aria-label={ariaLabel}
      className="min-h-11 shrink-0 rounded-xl px-3 text-sm font-medium text-red-700 active:bg-zinc-100 dark:text-red-400 dark:active:bg-zinc-800"
    >
      {label}
    </button>
  );
}
