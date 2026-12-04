import "server-only";
import { createClient } from "@/lib/supabase/server";
import {
  openInvites,
  parseJoinStatus,
  type Invite,
  type JoinStatus,
} from "./invites";

export type Member = {
  userId: string;
  email: string;
  role: "owner" | "member";
  isYou: boolean;
};

export type MembersData = {
  members: Member[];
  /** Invites that can still be used, newest first. */
  invites: Invite[];
  /** Whether the signed-in person owns the household. */
  youOwn: boolean;
  readAt: number;
};

/**
 * The members of the signed-in person's household, with their emails, and its open invites
 * (ADR 0010). household_members_list returns only the caller's own household's members; RLS
 * returns only their own household's invites. Not cached (ADR 0003).
 */
export async function getMembersData(
  householdId: string,
): Promise<MembersData> {
  const supabase = await createClient();
  const [members, invites] = await Promise.all([
    supabase.rpc("household_members_list"),
    supabase
      .from("household_invites")
      .select("id, created_by, created_at, expires_at, used_at, revoked_at")
      .eq("household_id", householdId)
      .is("used_at", null)
      .is("revoked_at", null),
  ]);
  if (members.error || invites.error) {
    const failed = members.error ?? invites.error;
    throw new Error(`Couldn't load household members: ${failed?.message}`);
  }

  const readAt = Date.now();
  const list: Member[] = members.data.map((m) => ({
    userId: m.user_id,
    email: m.email,
    role: m.role === "owner" ? "owner" : "member",
    isYou: m.is_you,
  }));
  return {
    members: list,
    invites: openInvites(
      invites.data.map((i) => ({
        id: i.id,
        createdBy: i.created_by,
        createdAt: i.created_at,
        expiresAt: i.expires_at,
        usedAt: i.used_at,
        revokedAt: i.revoked_at,
      })),
      readAt,
    ),
    youOwn: list.some((m) => m.isYou && m.role === "owner"),
    readAt,
  };
}

export type JoinPreview = {
  householdName: string;
  invitedBy: string | null;
  status: JoinStatus;
};

/**
 * What the join page shows before anyone taps Join (ADR 0010). Only reads: joining happens in
 * the Join button's Server Action. Unknown codes come back as "unknown".
 */
export async function getJoinPreview(code: string): Promise<JoinPreview> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .rpc("household_invite_preview", { code })
    .maybeSingle();
  if (error) {
    throw new Error(`Couldn't load the invite: ${error.message}`);
  }
  if (!data) return { householdName: "", invitedBy: null, status: "unknown" };
  return {
    householdName: data.household_name,
    invitedBy: data.invited_by,
    status: parseJoinStatus(data.status),
  };
}
