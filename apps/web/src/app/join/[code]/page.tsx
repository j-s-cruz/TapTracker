import { Suspense } from "react";
import type { Metadata } from "next";
import { getCurrentUser } from "@/features/auth/current-user";
import { isInviteCode } from "@/features/households/invites";
import { JoinPanel } from "@/features/households/join-panel";
import { getJoinPreview } from "@/features/households/members-queries";

export const metadata: Metadata = {
  title: "Join a household · TapTracker",
  robots: { index: false, follow: false },
};

// An invite link (M4c task 3; ADR 0010). Rendering only reads what the invite is for; joining
// happens when the person taps Join. Signed out, the proxy sends the visitor to sign in and
// back here.
export default function JoinPage({ params }: PageProps<"/join/[code]">) {
  return (
    <main className="mx-auto flex w-full max-w-sm flex-1 flex-col justify-center gap-6 px-4 pt-[max(2rem,env(safe-area-inset-top))] pb-[max(2rem,env(safe-area-inset-bottom))]">
      {/* Reads the session and the URL, so it streams in behind the boundary (Cache Components). */}
      <Suspense
        fallback={
          <p className="text-center text-zinc-500">Opening the invite…</p>
        }
      >
        <Join params={params} />
      </Suspense>
    </main>
  );
}

async function Join({ params }: Pick<PageProps<"/join/[code]">, "params">) {
  const [user, { code }] = await Promise.all([getCurrentUser(), params]);
  const preview = isInviteCode(code)
    ? await getJoinPreview(code)
    : { householdName: "", invitedBy: null, status: "unknown" as const };
  // Next.js keeps this page's state after you leave, even if someone else signs in (Cache
  // Components). The key gives each person their own page.
  return <JoinPanel key={`${user.id}-${code}`} code={code} preview={preview} />;
}
