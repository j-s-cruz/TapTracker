import { describe, expect, it } from "vitest";
import {
  describeExpiry,
  inviteLink,
  isInviteCode,
  joinErrorMessage,
  joinStatusMessage,
  openInvites,
  parseJoinStatus,
  type Invite,
} from "./invites";

describe("inviteLink", () => {
  it("always points at the production site", () => {
    expect(inviteLink("abcdefghijklmnopqrstuv")).toBe(
      "https://taptracker.vercel.app/join/abcdefghijklmnopqrstuv",
    );
  });
});

describe("isInviteCode", () => {
  it("accepts the 22 base64url characters create_household_invite makes", () => {
    expect(isInviteCode("AZaz09-_AZaz09-_AZaz09")).toBe(true);
  });

  it("refuses anything else", () => {
    expect(isInviteCode("")).toBe(false);
    expect(isInviteCode("a".repeat(21))).toBe(false);
    expect(isInviteCode("a".repeat(23))).toBe(false);
    expect(isInviteCode("a".repeat(21) + "/")).toBe(false);
    expect(isInviteCode("a".repeat(21) + "=")).toBe(false);
  });
});

describe("describeExpiry", () => {
  const now = Date.parse("2026-12-04T12:00:00Z");

  it("counts days left, to the nearest day", () => {
    expect(describeExpiry("2026-12-11T12:00:00Z", now)).toBe(
      "expires in 7 days",
    );
    // A new invite, seen a moment after it was made.
    expect(describeExpiry("2026-12-11T11:59:58Z", now)).toBe(
      "expires in 7 days",
    );
    expect(describeExpiry("2026-12-06T13:00:00Z", now)).toBe(
      "expires in 2 days",
    );
    expect(describeExpiry("2026-12-05T13:00:00Z", now)).toBe(
      "expires in 1 day",
    );
  });

  it("says less than a day in its last 24 hours", () => {
    expect(describeExpiry("2026-12-05T11:59:59Z", now)).toBe(
      "expires in less than a day",
    );
    expect(describeExpiry("2026-12-04T12:01:00Z", now)).toBe(
      "expires in less than a day",
    );
  });

  it("says expired once it has", () => {
    expect(describeExpiry("2026-12-04T11:59:59Z", now)).toBe("expired");
  });
});

describe("openInvites", () => {
  const now = Date.parse("2026-12-04T12:00:00Z");
  const base: Invite = {
    id: "1",
    createdBy: null,
    createdAt: "2026-12-04T10:00:00Z",
    expiresAt: "2026-12-11T10:00:00Z",
    usedAt: null,
    revokedAt: null,
  };

  it("keeps only unused, unrevoked, unexpired invites, newest first", () => {
    const invites: Invite[] = [
      { ...base, id: "old", createdAt: "2026-12-01T10:00:00Z" },
      { ...base, id: "used", usedAt: "2026-12-04T11:00:00Z" },
      { ...base, id: "revoked", revokedAt: "2026-12-04T11:00:00Z" },
      { ...base, id: "expired", expiresAt: "2026-12-04T11:00:00Z" },
      { ...base, id: "new" },
    ];
    expect(openInvites(invites, now).map((i) => i.id)).toEqual(["new", "old"]);
  });
});

describe("parseJoinStatus", () => {
  it("knows every status household_invite_preview returns", () => {
    for (const status of [
      "ok",
      "member",
      "used",
      "revoked",
      "expired",
      "shared",
      "not_empty",
    ]) {
      expect(parseJoinStatus(status)).toBe(status);
    }
  });

  it("treats anything else as an invite that doesn't work", () => {
    expect(parseJoinStatus("something new")).toBe("used");
  });
});

describe("joinStatusMessage", () => {
  it("has nothing to explain when they can join", () => {
    expect(joinStatusMessage("ok")).toBeNull();
  });

  it("explains every other status", () => {
    for (const status of [
      "member",
      "used",
      "revoked",
      "expired",
      "shared",
      "not_empty",
    ] as const) {
      expect(joinStatusMessage(status)).toMatch(/\S/);
    }
  });
});

describe("joinErrorMessage", () => {
  it("explains each refusal from accept_household_invite", () => {
    expect(joinErrorMessage({ code: "P0002", message: "" })).toBe(
      joinStatusMessage("unknown"),
    );
    expect(joinErrorMessage({ code: "22023", message: "" })).toBe(
      joinStatusMessage("used"),
    );
    expect(
      joinErrorMessage({
        code: "55000",
        message: "your household has other members",
      }),
    ).toBe(joinStatusMessage("shared"));
    expect(
      joinErrorMessage({
        code: "55000",
        message: "your list or items are not empty",
      }),
    ).toBe(joinStatusMessage("not_empty"));
  });

  it("falls back to a general message", () => {
    expect(joinErrorMessage({ code: "XX000", message: "boom" })).toBe(
      "Something went wrong. Try again.",
    );
  });
});
