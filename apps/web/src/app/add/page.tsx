import { Suspense } from "react";
import type { Metadata } from "next";
import { AddScreen } from "@/features/add";
import { getCurrentUser } from "@/features/auth/current-user";
import { NoHousehold } from "@/features/households/no-household";
import { getAddScreenData } from "@/features/add/queries";

/** Room for the "added" notification its add sends about a minute later (ADR 0011). */
export const maxDuration = 90;

export const metadata: Metadata = { title: "Add items · TapTracker" };

// The Add screen (M1 task 4b): opened by the ➕ button on the list.
export default function AddPage() {
  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col px-4 pt-[max(1rem,env(safe-area-inset-top))] pb-24">
      {/* Reads the session, so it streams in behind the boundary (Cache Components). */}
      <Suspense
        fallback={<p className="py-8 text-zinc-500">Loading your items…</p>}
      >
        <Screen />
      </Suspense>
    </main>
  );
}

async function Screen() {
  const [user, data] = await Promise.all([
    getCurrentUser(),
    getAddScreenData(),
  ]);
  if (!data) {
    return <NoHousehold />;
  }
  // Next.js keeps a hidden page's state, even if someone else signs in. The key resets it for
  // a different user and keeps the same user's drafts.
  return <AddScreen key={user.id} data={data} />;
}
