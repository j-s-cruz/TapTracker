import { Suspense } from "react";
import { signOut } from "@/features/auth";
import { getCurrentUser } from "@/features/auth/current-user";
import { getMyHouseholds } from "@/features/households";

// Placeholder home until M1 task 4 (the list page) replaces it.
export default function Home() {
  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col gap-4 px-4 pt-[max(2rem,env(safe-area-inset-top))] pb-[env(safe-area-inset-bottom)]">
      <h1 className="text-2xl font-semibold">TapTracker</h1>
      {/* Reads the session, so it streams in behind the boundary (Cache Components). */}
      <Suspense
        fallback={<p className="text-zinc-500">Loading your household…</p>}
      >
        <Account />
      </Suspense>
    </main>
  );
}

async function Account() {
  const [user, households] = await Promise.all([
    getCurrentUser(),
    getMyHouseholds(),
  ]);

  return (
    <section className="flex flex-col gap-4">
      <p className="text-zinc-600 dark:text-zinc-400">
        Signed in as{" "}
        <span className="font-medium text-zinc-900 dark:text-zinc-100">
          {user.email}
        </span>
      </p>
      <ul className="flex flex-col gap-2">
        {households.map((household) => (
          <li
            key={household.id}
            className="rounded-xl border border-zinc-200 px-4 py-3 dark:border-zinc-800"
          >
            {household.name}
          </li>
        ))}
      </ul>
      <p className="text-sm text-zinc-500">
        Your grocery list arrives in the next task.
      </p>
      <form action={signOut}>
        <button
          type="submit"
          className="rounded-xl border border-zinc-300 px-4 py-2 text-sm font-medium active:opacity-80 dark:border-zinc-700"
        >
          Sign out
        </button>
      </form>
    </section>
  );
}
