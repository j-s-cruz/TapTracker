"use server";

import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { isUuid } from "@/features/list/input";
import { createClient } from "@/lib/supabase/server";
import { inviteLink, isInviteCode, joinErrorMessage } from "./invites";

// Invites and members (ADR 0010). Every change goes through a database function that checks
// the caller's household and role itself; the session is checked here first for a clear message.

type Failure = { ok: false; error: string };

const SIGNED_OUT: Failure = {
  ok: false,
  error: "You've been signed out. Reload the page to sign in again.",
};
const FAILED: Failure = {
  ok: false,
  error: "Something went wrong. Try again.",
};

async function signedInClient() {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  return data?.claims?.sub ? supabase : null;
}

/** Make an invite. Its link comes back only here, to be shown once. */
export async function createInvite(): Promise<
  { ok: true; link: string } | Failure
> {
  const supabase = await signedInClient();
  if (!supabase) return SIGNED_OUT;

  const { data, error } = await supabase.rpc("create_household_invite");
  if (error?.code === "P0001") {
    return {
      ok: false,
      error: "You have 10 open invites. Cancel one before making another.",
    };
  }
  if (error || !isInviteCode(data)) return FAILED;
  refresh();
  return { ok: true, link: inviteLink(data) };
}

/** Cancel an unused invite: its link stops working at once. */
export async function revokeInvite(input: {
  inviteId: string;
}): Promise<{ ok: true } | Failure> {
  if (!isUuid(input.inviteId)) return FAILED;
  const supabase = await signedInClient();
  if (!supabase) return SIGNED_OUT;

  const { error } = await supabase.rpc("revoke_household_invite", {
    invite: input.inviteId,
  });
  if (error) return FAILED;
  refresh();
  return { ok: true };
}

/** The owner removes a member, who gets a new empty household of their own. */
export async function removeMember(input: {
  userId: string;
}): Promise<{ ok: true } | Failure> {
  if (!isUuid(input.userId)) return FAILED;
  const supabase = await signedInClient();
  if (!supabase) return SIGNED_OUT;

  const { error } = await supabase.rpc("remove_household_member", {
    person: input.userId,
  });
  if (error?.code === "42501") {
    return {
      ok: false,
      error: "Only the household's owner can remove people.",
    };
  }
  if (error) return FAILED;
  refresh();
  return { ok: true };
}

/** A member leaves, and gets a new empty household. Then the list, which is now theirs. */
export async function leaveHousehold(): Promise<Failure> {
  const supabase = await signedInClient();
  if (!supabase) return SIGNED_OUT;

  const { error } = await supabase.rpc("leave_household");
  if (error?.code === "42501") {
    return { ok: false, error: "The owner can't leave the household." };
  }
  if (error) return FAILED;
  redirect("/");
}

/**
 * Join the household an invite is for, only when the person taps Join (never on render), then
 * go to its list.
 */
export async function joinHousehold(input: { code: string }): Promise<Failure> {
  if (!isInviteCode(input.code)) {
    return {
      ok: false,
      error: joinErrorMessage({ code: "P0002", message: "" }),
    };
  }
  const supabase = await signedInClient();
  if (!supabase) return SIGNED_OUT;

  const { error } = await supabase.rpc("accept_household_invite", {
    code: input.code,
  });
  if (error) return { ok: false, error: joinErrorMessage(error) };
  redirect("/");
}
