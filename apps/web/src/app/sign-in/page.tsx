import { Suspense } from "react";
import type { Metadata } from "next";
import { SignInForm } from "@/features/auth";

export const metadata: Metadata = { title: "Sign in · TapTracker" };

export default function SignInPage() {
  return (
    <main className="mx-auto flex w-full max-w-sm flex-1 flex-col justify-center gap-6 px-4 pt-[max(2rem,env(safe-area-inset-top))] pb-[max(2rem,env(safe-area-inset-bottom))]">
      <div className="flex flex-col gap-1">
        <h1 className="text-3xl font-semibold">TapTracker</h1>
        <p className="text-zinc-600 dark:text-zinc-400">
          Sign in with a code sent to your email. No password needed.
        </p>
      </div>
      {/* The form reads ?next= from the URL, which is request data (Cache Components). */}
      <Suspense>
        <SignInForm />
      </Suspense>
    </main>
  );
}
