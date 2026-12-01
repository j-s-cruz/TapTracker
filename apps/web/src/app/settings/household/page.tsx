import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { getCurrentUser } from "@/features/auth/current-user";
import { NoHousehold } from "@/features/households/no-household";
import { listTimeZones } from "@/features/households/settings";
import { HouseholdSettingsForm } from "@/features/households/settings-form";
import { getHouseholdSettings } from "@/features/households/settings-queries";

export const metadata: Metadata = { title: "Household · TapTracker" };

// Household settings (M3 task 5; ADR 0007): the time zone. The number of people is hidden.
export default function HouseholdPage() {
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
        <h1 className="text-2xl font-semibold">Household</h1>
      </header>
      <p className="text-zinc-600 dark:text-zinc-400">
        Everyone in your household shares this setting.
      </p>
      {/* Reads the session, so it streams in behind the boundary (Cache Components). */}
      <Suspense
        fallback={<p className="py-4 text-zinc-500">Loading your settings…</p>}
      >
        <Settings />
      </Suspense>
    </main>
  );
}

async function Settings() {
  const [, settings] = await Promise.all([
    getCurrentUser(),
    getHouseholdSettings(),
  ]);
  if (!settings) return <NoHousehold />;
  return (
    <HouseholdSettingsForm settings={settings} timeZones={listTimeZones()} />
  );
}
