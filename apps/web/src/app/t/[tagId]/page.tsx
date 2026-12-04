import { Suspense } from "react";
import type { Metadata } from "next";
import { getCurrentUser } from "@/features/auth/current-user";
import { TapResult } from "@/features/shortcuts";

/** Room for the "added" notification its add sends about a minute later (ADR 0011). */
export const maxDuration = 90;

export const metadata: Metadata = {
  title: "Sticker · TapTracker",
  robots: { index: false, follow: false },
};

// The address written on every sticker (ADR 0001 stage 2): a phone that reads the sticker in
// the background opens this page, which adds the sticker's item for a signed-in member.
// Signed out, the proxy sends the visitor to sign in and back here.
export default function StickerPage({ params }: PageProps<"/t/[tagId]">) {
  return (
    <main className="mx-auto flex w-full max-w-sm flex-1 flex-col justify-center gap-6 px-4 pt-[max(2rem,env(safe-area-inset-top))] pb-[max(2rem,env(safe-area-inset-bottom))]">
      {/* Reads the session and the URL, so it streams in behind the boundary (Cache Components). */}
      <Suspense
        fallback={
          <p className="text-center text-zinc-500">Adding to your list…</p>
        }
      >
        <Tap params={params} />
      </Suspense>
    </main>
  );
}

async function Tap({ params }: Pick<PageProps<"/t/[tagId]">, "params">) {
  const [user, { tagId }] = await Promise.all([getCurrentUser(), params]);
  // Next.js keeps this page's state after you leave, even if someone else signs in (Cache
  // Components). The key gives each person their own tap and never shows them another's.
  return <TapResult key={user.id} tagId={tagId} />;
}
