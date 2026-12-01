import { Suspense } from "react";
import Link from "next/link";
import { getRunningLow } from "./queries";

/**
 * The list page's link to Running low (ADR 0008). The link is always there, and its height
 * never changes. The count loads separately, so it can't hold up the list or move it.
 */
export function RunningLowLink() {
  return (
    <Link
      href="/running-low"
      className="flex h-12 shrink-0 items-center justify-between rounded-2xl border border-zinc-200 px-4 font-medium active:bg-zinc-100 dark:border-zinc-700 dark:active:bg-zinc-800"
    >
      Running low
      <span className="flex items-center gap-2 text-zinc-600 dark:text-zinc-400">
        <span className="tabular-nums">
          <Suspense fallback={null}>
            <Count />
          </Suspense>
        </span>
        <span aria-hidden>›</span>
      </span>
    </Link>
  );
}

/** Shows no number if it couldn't be loaded, so a failure can't look like 0. */
async function Count() {
  const result = await getRunningLow();
  if (result.kind !== "ready") return null;
  const count = result.data.items.length;
  return (
    <>
      {count}
      <span className="sr-only">{count === 1 ? " item" : " items"}</span>
    </>
  );
}
