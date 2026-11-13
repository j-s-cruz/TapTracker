import { signOut } from "@/features/auth";

/**
 * Shown when the signed-in session has no household: briefly right after sign-up, or when the
 * session belongs to an account that no longer exists (its token stays valid until it
 * expires). Signing out is always offered so it's never a dead end.
 */
export function NoHousehold() {
  return (
    <div className="flex flex-col items-start gap-3 py-8">
      <p className="text-zinc-500">
        We couldn&apos;t find your household. Reload in a moment, or sign out
        and sign in again.
      </p>
      <form action={signOut}>
        <button
          type="submit"
          className="rounded-xl border border-zinc-300 px-4 py-2 text-sm font-medium active:opacity-80 dark:border-zinc-700"
        >
          Sign out
        </button>
      </form>
    </div>
  );
}
