import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { getCurrentUser } from "@/features/auth/current-user";
import { NoHousehold } from "@/features/households/no-household";
import { getRunningLow } from "@/features/reminders/queries";
import { RunningLowFailed } from "@/features/reminders/running-low-failed";
import { RunningLowView } from "@/features/reminders/running-low-view";

export const metadata: Metadata = { title: "Running low · TapTracker" };

// Items that may run low soon, and one-tap adding (M4a task 3; ADR 0008).
export default function RunningLowPage() {
  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col gap-4 px-4 pt-[max(1rem,env(safe-area-inset-top))] pb-[max(2rem,env(safe-area-inset-bottom))]">
      <header className="flex items-center gap-2">
        <Link
          href="/"
          aria-label="Back to the list"
          className="flex size-11 shrink-0 items-center justify-center rounded-full text-2xl text-zinc-600 active:bg-zinc-100 dark:text-zinc-400 dark:active:bg-zinc-800"
        >
          ‹
        </Link>
        <h1 className="text-2xl font-semibold">Running low</h1>
      </header>
      {/* Reads the session and the clock, so it streams in behind the boundary (Cache
          Components). */}
      <Suspense
        fallback={
          <p className="py-4 text-zinc-500">Checking what’s running low…</p>
        }
      >
        <RunningLow />
      </Suspense>
    </main>
  );
}

async function RunningLow() {
  const [user, result] = await Promise.all([getCurrentUser(), getRunningLow()]);
  if (result.kind === "failed") return <RunningLowFailed />;
  if (result.kind === "no-household") return <NoHousehold />;
  // Next.js keeps a hidden page's state, even if someone else signs in. The key resets it for
  // a different user.
  return <RunningLowView key={user.id} data={result.data} />;
}
