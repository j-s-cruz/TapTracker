import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { getCurrentUser } from "@/features/auth/current-user";
import { NoHousehold } from "@/features/households/no-household";
import { ItemsView } from "@/features/items/items-view";
import { getItemPredictions } from "@/features/items/queries";

export const metadata: Metadata = { title: "Items · TapTracker" };

// Every item's prediction, from its check-offs (M3 task 6; ADR 0007).
export default function ItemsPage() {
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
        <h1 className="text-2xl font-semibold">Items</h1>
      </header>
      {/* Reads the session and the clock, so it streams in behind the boundary (Cache
          Components). */}
      <Suspense
        fallback={<p className="py-4 text-zinc-500">Loading your items…</p>}
      >
        <Items />
      </Suspense>
    </main>
  );
}

async function Items() {
  const [, data] = await Promise.all([getCurrentUser(), getItemPredictions()]);
  return data ? <ItemsView data={data} /> : <NoHousehold />;
}
