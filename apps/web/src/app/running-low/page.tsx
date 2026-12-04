import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { unstable_rethrow } from "next/navigation";
import { getCurrentUser } from "@/features/auth/current-user";
import { NoHousehold } from "@/features/households/no-household";
import { getReminderCardData } from "@/features/reminders/push-queries";
import { getRunningLow } from "@/features/reminders/queries";
import { ReminderCard } from "@/features/reminders/reminder-card";
import { RunningLowFailed } from "@/features/reminders/running-low-failed";
import { RunningLowView } from "@/features/reminders/running-low-view";

/** Room for the "added" notification its add sends about a minute later (ADR 0011). */
export const maxDuration = 90;

export const metadata: Metadata = { title: "Running low · TapTracker" };

// Items that may run low soon, and one-tap adding (M4a task 3; ADR 0008), with the card that
// turns reminder notifications on for this device (M4b task 3; ADR 0009).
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
  const [user, result, reminders] = await Promise.all([
    getCurrentUser(),
    getRunningLow(),
    // The card is extra: if it can't load, the rest of the page still works.
    getReminderCardData().catch((error: unknown) => {
      // Next.js stops prerendering by throwing; let that through.
      unstable_rethrow(error);
      console.error("Couldn't load the reminder card:", error);
      return null;
    }),
  ]);
  if (result.kind === "failed") return <RunningLowFailed />;
  if (result.kind === "no-household") return <NoHousehold />;
  // Next.js keeps a hidden page's state, even if someone else signs in. The keys reset it for
  // a different user.
  return (
    <>
      {reminders && (
        <ReminderCard
          key={`reminders-${user.id}`}
          userId={user.id}
          data={reminders}
        />
      )}
      <RunningLowView key={user.id} data={result.data} />
    </>
  );
}
