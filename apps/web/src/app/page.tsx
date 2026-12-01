import { Suspense } from "react";
import Link from "next/link";
import { signOut } from "@/features/auth";
import { getCurrentUser } from "@/features/auth/current-user";
import { ListView } from "@/features/list";
import { getListPageData } from "@/features/list/queries";
import { NoHousehold } from "@/features/households/no-household";
import { RunningLowLink } from "@/features/reminders/running-low-link";

// The grocery list (M1 task 4): the home screen of the installed app.
export default function Home() {
  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col gap-4 px-4 pt-[max(1.25rem,env(safe-area-inset-top))] pb-[max(2rem,env(safe-area-inset-bottom))]">
      {/* Reads the session, so it streams in behind the boundary (Cache Components). */}
      <Suspense fallback={<ListSkeleton />}>
        <List />
      </Suspense>
    </main>
  );
}

async function List() {
  const [user, data] = await Promise.all([getCurrentUser(), getListPageData()]);

  return (
    <>
      <header className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-semibold">TapTracker</h1>
          {data && (
            <p className="text-sm text-zinc-500">{data.household.name}</p>
          )}
        </div>
        <AccountMenu email={user.email} />
      </header>
      {/* The keys reset anything kept (errors, open edits, the Running low count) when a
          different user signs in. */}
      {data && <RunningLowLink key={`running-low-${user.id}`} />}
      {data ? <ListView key={user.id} data={data} /> : <NoHousehold />}
    </>
  );
}

/** A small menu with no JavaScript: <details> opens and closes it. */
function AccountMenu({ email }: { email: string | null }) {
  return (
    <details className="relative">
      <summary
        aria-label="Account menu"
        className="flex size-11 cursor-pointer list-none items-center justify-center rounded-full text-xl text-zinc-600 active:bg-zinc-100 dark:text-zinc-400 dark:active:bg-zinc-800"
      >
        ⋯
      </summary>
      <div className="absolute right-0 z-20 mt-1 w-60 rounded-2xl border border-zinc-200 bg-white p-2 shadow-lg dark:border-zinc-700 dark:bg-zinc-900">
        <p className="truncate px-3 py-2 text-sm text-zinc-500">{email}</p>
        <Link
          href="/items"
          className="block rounded-xl px-3 py-2.5 active:bg-zinc-100 dark:active:bg-zinc-800"
        >
          Items
        </Link>
        <Link
          href="/settings/household"
          className="block rounded-xl px-3 py-2.5 active:bg-zinc-100 dark:active:bg-zinc-800"
        >
          Household
        </Link>
        <Link
          href="/settings/shortcuts"
          className="block rounded-xl px-3 py-2.5 active:bg-zinc-100 dark:active:bg-zinc-800"
        >
          Connect Shortcuts
        </Link>
        <form action={signOut}>
          <button
            type="submit"
            className="w-full rounded-xl px-3 py-2.5 text-left active:bg-zinc-100 dark:active:bg-zinc-800"
          >
            Sign out
          </button>
        </form>
      </div>
    </details>
  );
}

function ListSkeleton() {
  return (
    <div
      aria-busy="true"
      aria-label="Loading your list"
      className="flex flex-col gap-4"
    >
      <div className="h-8 w-40 rounded-lg bg-zinc-100 dark:bg-zinc-800" />
      <div className="h-13 rounded-2xl bg-zinc-100 dark:bg-zinc-800" />
      {[0, 1, 2].map((i) => (
        <div key={i} className="h-12 rounded-xl bg-zinc-50 dark:bg-zinc-900" />
      ))}
    </div>
  );
}
