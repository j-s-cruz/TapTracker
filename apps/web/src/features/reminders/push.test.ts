import { describe, expect, it } from "vitest";
import {
  REMINDER_NOTIFICATION,
  addedOnHere,
  TEST_NOTIFICATION,
  base64UrlToBytes,
  classifyPushStatus,
  describeLastCheck,
  deviceOwnership,
  parsePushSubscription,
  reminderCardState,
  sendToAll,
  type CardInput,
} from "./push";

const KEY = "B".repeat(87);
const AUTH = "a".repeat(22);
const ENDPOINT = "https://web.push.apple.com/QAbc123_-x";

describe("notifications", () => {
  it("never name items or counts, and open Running low", () => {
    for (const n of [REMINDER_NOTIFICATION, TEST_NOTIFICATION]) {
      expect(n.title).toBe("TapTracker");
      expect(n.url).toBe("/running-low");
      expect(n.body).not.toMatch(/\d/);
    }
    expect(REMINDER_NOTIFICATION.body).toBe(
      "Some items may be running low. Tap to check.",
    );
  });
});

describe("base64UrlToBytes", () => {
  it("reads base64url without padding, as push keys are written", () => {
    expect([...base64UrlToBytes("AQID_-8")]).toEqual([1, 2, 3, 255, 239]);
    expect([...base64UrlToBytes("")]).toEqual([]);
  });

  it("reads a 65-byte public key", () => {
    const key = Buffer.alloc(65, 7).toString("base64url");
    expect(base64UrlToBytes(key)).toHaveLength(65);
  });
});

describe("parsePushSubscription", () => {
  const sub = (endpoint: string, p256dh = KEY, auth = AUTH) => ({
    endpoint,
    expirationTime: null,
    keys: { p256dh, auth },
  });

  it("reads a subscription from Apple's push service", () => {
    expect(parsePushSubscription(sub(ENDPOINT))).toEqual({
      endpoint: ENDPOINT,
      p256dh: KEY,
      auth: AUTH,
    });
  });

  it.each([
    ["another push service", "https://fcm.googleapis.com/fcm/send/abc"],
    ["http", "http://web.push.apple.com/QAbc"],
    ["a look-alike host", "https://web.push.apple.com.evil.example/QAbc"],
    ["a host ending like Apple's", "https://evilpush.apple.com.example/QAbc"],
    ["no path", "https://web.push.apple.com/"],
    ["a very long address", `https://web.push.apple.com/${"x".repeat(2100)}`],
  ])("refuses %s", (_, endpoint) => {
    expect(parsePushSubscription(sub(endpoint))).toBeNull();
  });

  it.each([
    ["a short key", sub(ENDPOINT, "B".repeat(20))],
    ["a key with spaces", sub(ENDPOINT, `${"B".repeat(80)} ${"B".repeat(6)}`)],
    ["a missing auth secret", { endpoint: ENDPOINT, keys: { p256dh: KEY } }],
    ["no keys", { endpoint: ENDPOINT }],
    ["not an object", "nope"],
    ["null", null],
  ])("refuses %s", (_, input) => {
    expect(parsePushSubscription(input)).toBeNull();
  });
});

describe("classifyPushStatus", () => {
  it.each([
    [201, "sent"],
    [200, "sent"],
    [410, "gone"],
    [404, "gone"],
    [403, "failed"],
    [413, "failed"],
    [429, "failed"],
    [500, "failed"],
    [503, "failed"],
    [0, "failed"],
  ])("treats %i as %s", (status, result) => {
    expect(classifyPushStatus(status)).toBe(result);
  });
});

describe("sendToAll", () => {
  const device = (id: string) => ({
    id,
    endpoint: `${ENDPOINT}${id}`,
    p256dh: KEY,
    auth: AUTH,
  });

  it("counts what was sent, failed or gone, and lists the gone devices", async () => {
    const replies: Record<string, number> = { a: 201, b: 410, c: 404, d: 429 };
    const result = await sendToAll(
      ["a", "b", "c", "d"].map(device),
      REMINDER_NOTIFICATION,
      async (to) => replies[to.id] ?? 500,
    );
    expect(result).toEqual({ sent: 1, failed: 1, goneIds: ["b", "c"] });
  });

  it("treats an error while sending as a failure, and keeps going", async () => {
    const tried: string[] = [];
    const result = await sendToAll(
      ["a", "b"].map(device),
      TEST_NOTIFICATION,
      async (to) => {
        tried.push(to.id);
        if (to.id === "a") throw new Error("offline");
        return 201;
      },
    );
    expect(tried).toEqual(["a", "b"]);
    expect(result).toEqual({ sent: 1, failed: 1, goneIds: [] });
  });

  it("sends the notification it was given", async () => {
    const seen: unknown[] = [];
    await sendToAll([device("a")], REMINDER_NOTIFICATION, async (_, n) => {
      seen.push(n);
      return 201;
    });
    expect(seen).toEqual([REMINDER_NOTIFICATION]);
  });

  it("handles no devices", async () => {
    expect(await sendToAll([], REMINDER_NOTIFICATION, async () => 201)).toEqual(
      { sent: 0, failed: 0, goneIds: [] },
    );
  });
});

describe("reminderCardState", () => {
  const ready: CardInput = {
    configured: true,
    supported: true,
    standalone: true,
    timeZoneSet: true,
    permission: "default",
    onHere: false,
  };
  const state = (change: Partial<CardInput>) =>
    reminderCardState({ ...ready, ...change });

  it("offers to turn reminders on", () => {
    expect(state({})).toBe("off");
    expect(state({ permission: "granted" })).toBe("off");
  });

  it("says when they're on here", () => {
    expect(state({ onHere: true, permission: "granted" })).toBe("on");
  });

  it("keeps saying on, even if the time zone is later cleared", () => {
    expect(state({ onHere: true, timeZoneSet: false })).toBe("on");
  });

  it("asks for a time zone first", () => {
    expect(state({ timeZoneSet: false })).toBe("no-time-zone");
  });

  it("says notifications are off in Settings", () => {
    expect(state({ permission: "denied" })).toBe("denied");
    expect(state({ permission: "denied", timeZoneSet: false })).toBe("denied");
  });

  it("asks to open the Home Screen app when the browser can't do push", () => {
    expect(state({ supported: false, standalone: false })).toBe("install");
  });

  it("says this browser can't, when it's already the Home Screen app", () => {
    expect(state({ supported: false, standalone: true })).toBe("unsupported");
  });

  it("says when reminders aren't set up on the server", () => {
    expect(state({ configured: false })).toBe("not-configured");
    expect(state({ configured: false, onHere: true })).toBe("not-configured");
  });
});

describe("deviceOwnership", () => {
  const me = "user-me";
  const mine = { userId: me, subscriptionId: "sub-1" };

  it("is none when the browser has no subscription", () => {
    expect(
      deviceOwnership({
        browserEndpoint: null,
        stored: mine,
        currentUserId: me,
        mySubscriptionIds: ["sub-1"],
      }),
    ).toBe("none");
  });

  it("is mine when this person saved it and it still exists", () => {
    expect(
      deviceOwnership({
        browserEndpoint: ENDPOINT,
        stored: mine,
        currentUserId: me,
        mySubscriptionIds: ["sub-0", "sub-1"],
      }),
    ).toBe("mine");
  });

  it("is lost when this person saved it but it was removed", () => {
    expect(
      deviceOwnership({
        browserEndpoint: ENDPOINT,
        stored: mine,
        currentUserId: me,
        mySubscriptionIds: [],
      }),
    ).toBe("lost");
  });

  it("is someone else's when another person saved it", () => {
    expect(
      deviceOwnership({
        browserEndpoint: ENDPOINT,
        stored: { userId: "user-other", subscriptionId: "sub-9" },
        currentUserId: me,
        mySubscriptionIds: ["sub-9"],
      }),
    ).toBe("someone-else");
  });

  it("is someone else's when nobody is recorded for it", () => {
    expect(
      deviceOwnership({
        browserEndpoint: ENDPOINT,
        stored: null,
        currentUserId: me,
        mySubscriptionIds: [],
      }),
    ).toBe("someone-else");
  });
});

describe("describeLastCheck", () => {
  const now = new Date("2026-12-03T18:00:00Z");
  const check = (claimedAt: string, outcome: string | null, sent = 0) =>
    describeLastCheck({ claimedAt, outcome, sent }, now, "America/Toronto");

  it("says nothing before the first check", () => {
    expect(describeLastCheck(null, now, "UTC")).toBeNull();
  });

  it.each([
    [
      "2026-12-03T14:10:00Z",
      "nothing",
      0,
      "Last checked today. There was nothing to send.",
    ],
    ["2026-12-02T14:10:00Z", "sent", 1, "Last reminder: yesterday."],
    ["2026-11-28T14:10:00Z", "sent", 2, "Last reminder: Nov 28."],
    [
      "2026-12-03T14:10:00Z",
      "failed",
      0,
      "The last check, today, couldn't send. TapTracker will try again tomorrow.",
    ],
    ["2026-12-03T14:10:00Z", null, 0, "Checking today…"],
  ])("describes %s %s", (claimedAt, outcome, sent, text) => {
    expect(check(claimedAt, outcome, sent)).toBe(text);
  });

  it("uses the household's day, not the UTC day", () => {
    // 9:30 pm on Dec 2 in Toronto is already Dec 3 in UTC.
    expect(check("2026-12-03T02:30:00Z", "nothing")).toBe(
      "Last checked yesterday. There was nothing to send.",
    );
  });
});

describe("addedOnHere", () => {
  it("is on unless this device's subscription turned it off", () => {
    expect(addedOnHere("sub-1", [])).toBe(true);
    expect(addedOnHere("sub-1", ["sub-2"])).toBe(true);
    expect(addedOnHere("sub-1", ["sub-1"])).toBe(false);
  });

  it("is off when this device has no subscription of this person's", () => {
    expect(addedOnHere(null, [])).toBe(false);
  });
});
