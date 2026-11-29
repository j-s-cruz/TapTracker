import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { getCurrentUser } from "@/features/auth/current-user";
import {
  KeysPanel,
  SetupSteps,
  StickerSteps,
  StickersPanel,
} from "@/features/shortcuts";
import { getShortcutsPageData } from "@/features/shortcuts/queries";

export const metadata: Metadata = { title: "Connect Shortcuts · TapTracker" };

// Connect Shortcuts (M2 tasks 3–5; ADR 0005, ADR 0006): access keys, the shortcut setup, and
// stickers with their NFC automations.
export default function ShortcutsPage() {
  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col gap-6 px-4 pt-[max(1rem,env(safe-area-inset-top))] pb-[max(2rem,env(safe-area-inset-bottom))]">
      <header className="flex items-center gap-2">
        <Link
          href="/"
          aria-label="Back to the list"
          className="flex size-11 shrink-0 items-center justify-center rounded-full text-2xl text-zinc-600 active:bg-zinc-100 dark:text-zinc-400 dark:active:bg-zinc-800"
        >
          ‹
        </Link>
        <h1 className="text-2xl font-semibold">Connect Shortcuts</h1>
      </header>
      <p className="text-zinc-600 dark:text-zinc-400">
        Add to your list with Siri, the Shortcuts app or a sticker, without
        opening TapTracker.
      </p>
      {/* Reads the session, so it streams in behind the boundary (Cache Components). */}
      <Suspense
        fallback={<p className="py-4 text-zinc-500">Loading your keys…</p>}
      >
        <Panels />
      </Suspense>
      <SetupSteps />
      <StickerSteps />
    </main>
  );
}

async function Panels() {
  const [, data] = await Promise.all([
    getCurrentUser(),
    getShortcutsPageData(),
  ]);
  return (
    <>
      <KeysPanel data={data} />
      <StickersPanel data={data} />
    </>
  );
}
