"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";

/** Shown when what's running low couldn't be loaded. It never says that nothing is. */
export function RunningLowFailed() {
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  return (
    <div role="alert" className="flex flex-col items-start gap-3 py-4">
      <p>Couldn’t check what’s running low. Your list isn’t affected.</p>
      <button
        type="button"
        onClick={() => startTransition(() => router.refresh())}
        disabled={pending}
        className="min-h-11 rounded-xl bg-brand px-4 font-semibold text-white active:scale-[0.98] disabled:opacity-60"
      >
        {pending ? "Trying again…" : "Try again"}
      </button>
    </div>
  );
}
