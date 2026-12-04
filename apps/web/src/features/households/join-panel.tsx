"use client";

import { useLayoutEffect, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { joinStatusMessage } from "./invites";
import { joinHousehold } from "./members-actions";
import type { JoinPreview } from "./members-queries";

/**
 * "Join <household>?" (ADR 0010). Opening the link never joins: only the Join button does,
 * through a Server Action (a POST), so link previews and prefetching can't join anyone.
 */
export function JoinPanel({
  code,
  preview,
}: {
  code: string;
  preview: JoinPreview;
}) {
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  // Next.js keeps this page's state after you leave (Cache Components): drop an old message.
  const visit = useRef(0);
  useLayoutEffect(
    () => () => {
      visit.current += 1;
      setError(null);
    },
    [],
  );

  function join() {
    setError(null);
    const during = visit.current;
    startTransition(async () => {
      let result: { ok: false; error: string };
      try {
        // On success it goes to the list and doesn't return here.
        result = await joinHousehold({ code });
      } catch {
        result = {
          ok: false,
          error:
            "Couldn't reach TapTracker. Check your connection and try again.",
        };
      }
      if (visit.current === during) setError(result.error);
    });
  }

  const blocked = joinStatusMessage(preview.status);
  const name = preview.householdName || "this household";

  return (
    <div className="flex flex-col gap-6 text-center">
      <div className="flex flex-col gap-2">
        <h1 className="text-2xl font-semibold">
          {preview.status === "unknown" ? "Invite not found" : `Join ${name}?`}
        </h1>
        {preview.invitedBy && preview.status !== "unknown" && (
          <p className="text-zinc-600 dark:text-zinc-400">
            Invited by {preview.invitedBy}
          </p>
        )}
      </div>

      {blocked ? (
        <p role="status" className="text-zinc-700 dark:text-zinc-300">
          {blocked}
        </p>
      ) : (
        <>
          <p className="text-zinc-600 dark:text-zinc-400">
            You&apos;ll share one list with everyone in it, and they&apos;ll see
            your email address. Your own empty list goes away.
          </p>
          <button
            type="button"
            onClick={join}
            disabled={pending}
            className="min-h-12 rounded-2xl bg-brand px-4 font-semibold text-white active:scale-[0.98] disabled:opacity-60"
          >
            {pending ? "Joining…" : "Join"}
          </button>
        </>
      )}

      {error && (
        <p role="alert" className="text-sm text-red-700 dark:text-red-400">
          {error}
        </p>
      )}

      <Link
        href="/"
        className="min-h-11 rounded-xl px-4 py-3 text-sm font-medium text-brand-ink active:bg-zinc-100 dark:active:bg-zinc-800"
      >
        {preview.status === "member"
          ? "Go to the list"
          : "Not now, go to my list"}
      </Link>
    </div>
  );
}
