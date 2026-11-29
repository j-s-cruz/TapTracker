"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { tapSticker } from "./sticker-actions";

type State =
  | { status: "adding" }
  | { status: "done"; message: string }
  | { status: "failed"; error: string };

/**
 * The /t/<tagId> page's tap (ADR 0001 stage 2): add the sticker's item as soon as the page is
 * open. It runs from the browser as a Server Action (a POST), never while rendering, so link
 * previews and prefetching can't add anything.
 */
export function TapResult({ tagId }: { tagId: string }) {
  const [state, setState] = useState<State>({ status: "adding" });
  // React runs effects twice in development; one visit is one tap.
  const tapped = useRef(false);

  useEffect(() => {
    if (tapped.current) return;
    tapped.current = true;
    tapSticker({ tagId })
      .then((result) =>
        setState(
          result.ok
            ? { status: "done", message: result.message }
            : { status: "failed", error: result.error },
        ),
      )
      .catch(() =>
        setState({
          status: "failed",
          error:
            "TapTracker couldn't add that. Check your connection and try again.",
        }),
      );
  }, [tagId]);

  return (
    <div className="flex flex-col items-center gap-6 text-center">
      <div
        aria-hidden
        className={`flex size-20 items-center justify-center rounded-full text-4xl ${
          state.status === "failed"
            ? "bg-red-50 text-red-700 dark:bg-red-950 dark:text-red-400"
            : "bg-brand-soft text-brand-ink"
        }`}
      >
        {state.status === "adding" ? "…" : state.status === "done" ? "✓" : "!"}
      </div>
      <p role="status" className="text-xl font-semibold">
        {state.status === "adding"
          ? "Adding to your list…"
          : state.status === "done"
            ? state.message
            : state.error}
      </p>
      <div className="flex w-full flex-col gap-2">
        <Link
          href="/"
          className="flex min-h-12 items-center justify-center rounded-2xl bg-brand px-4 font-semibold text-white active:scale-[0.98]"
        >
          Open the list
        </Link>
        {state.status === "failed" && (
          <Link
            href="/settings/shortcuts"
            className="flex min-h-12 items-center justify-center rounded-2xl px-4 font-medium text-brand-ink active:bg-zinc-100 dark:active:bg-zinc-800"
          >
            Connect Shortcuts
          </Link>
        )}
      </div>
    </div>
  );
}
