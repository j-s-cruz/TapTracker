// Household invites (ADR 0010): the link, what an invite's state means to the person who opens
// it, and the messages for each refusal. The database functions check everything again.
import { SITE_URL } from "../shortcuts/site";

const DAY_MS = 24 * 60 * 60 * 1000;

/** An invite as members see it: never its code, which is shown once when it's made. */
export type Invite = {
  id: string;
  createdBy: string | null;
  createdAt: string;
  expiresAt: string;
  usedAt: string | null;
  revokedAt: string | null;
};

/**
 * What household_invite_preview says about an invite for the person opening it, plus
 * "unknown" for a code it doesn't know.
 */
export type JoinStatus =
  | "ok"
  | "member"
  | "used"
  | "revoked"
  | "expired"
  | "shared"
  | "not_empty"
  | "unknown";

const STATUSES: readonly JoinStatus[] = [
  "ok",
  "member",
  "used",
  "revoked",
  "expired",
  "shared",
  "not_empty",
];

/** The link to send. Always the production site, like stickers (ADR 0001). */
export function inviteLink(code: string): string {
  return `${SITE_URL}/join/${code}`;
}

/** The shape create_household_invite makes: 22 base64url characters. */
export function isInviteCode(input: string): boolean {
  return /^[A-Za-z0-9_-]{22}$/.test(input);
}

/**
 * "expires in 7 days" (to the nearest day, so a new invite says 7), "expires in 1 day",
 * "expires in less than a day" or "expired".
 */
export function describeExpiry(expiresAt: string, now: number): string {
  const left = Date.parse(expiresAt) - now;
  if (left <= 0) return "expired";
  if (left < DAY_MS) return "expires in less than a day";
  const days = Math.round(left / DAY_MS);
  return days === 1 ? "expires in 1 day" : `expires in ${days} days`;
}

/** Invites that can still be used, newest first. */
export function openInvites(invites: Invite[], now: number): Invite[] {
  return invites
    .filter((i) => !i.usedAt && !i.revokedAt && Date.parse(i.expiresAt) > now)
    .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
}

/** A status from the database. One this app doesn't know yet is treated as not working. */
export function parseJoinStatus(input: string): JoinStatus {
  return STATUSES.find((s) => s === input) ?? "used";
}

/** Why the person can't join, or null when they can. */
export function joinStatusMessage(status: JoinStatus): string | null {
  switch (status) {
    case "ok":
      return null;
    case "member":
      return "You're already in this household.";
    case "used":
      return "This invite has already been used. Ask for a new link.";
    case "revoked":
      return "This invite was cancelled. Ask for a new link.";
    case "expired":
      return "This invite has expired. Ask for a new link.";
    case "shared":
      return "You share a household with other people, so you can't join another one. Leave it first, from Household.";
    case "not_empty":
      return "Your own list already has items, so you can't join yet: joining would lose them. Lists can't be merged yet.";
    case "unknown":
      return "This invite link doesn't work. Check it, or ask for a new one.";
  }
}

/** The message for an error from accept_household_invite. */
export function joinErrorMessage(error: {
  code: string;
  message: string;
}): string {
  switch (error.code) {
    case "P0002":
      return joinStatusMessage("unknown") ?? "";
    case "22023":
      return joinStatusMessage("used") ?? "";
    case "55000":
      return (
        joinStatusMessage(
          error.message.includes("members") ? "shared" : "not_empty",
        ) ?? ""
      );
    default:
      return "Something went wrong. Try again.";
  }
}
