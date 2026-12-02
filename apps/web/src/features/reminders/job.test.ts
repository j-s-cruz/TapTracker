import { describe, expect, it } from "vitest";
import {
  isAuthorized,
  localHour,
  parseClaim,
  parseHouseholds,
  runReminders,
  type JobDeps,
} from "./job";
import { REMINDER_NOTIFICATION } from "./push";

const KEY = "B".repeat(87);
const AUTH = "a".repeat(22);

describe("isAuthorized", () => {
  const secret = "a-long-random-cron-secret-123456";

  it("accepts the right secret", () => {
    expect(isAuthorized(`Bearer ${secret}`, secret)).toBe(true);
  });

  it.each([
    ["no header", null],
    ["another secret", "Bearer not-the-secret-at-all-000000"],
    ["the secret without Bearer", secret],
    ["a longer value", `Bearer ${secret}x`],
    ["an empty Bearer", "Bearer "],
  ])("refuses %s", (_, header) => {
    expect(isAuthorized(header, secret)).toBe(false);
  });

  it("refuses everything when the secret isn't set or is too short", () => {
    expect(isAuthorized("Bearer ", undefined)).toBe(false);
    expect(isAuthorized("Bearer undefined", undefined)).toBe(false);
    expect(isAuthorized("Bearer short", "short")).toBe(false);
  });
});

describe("localHour", () => {
  it("gives the hour in the household's time zone", () => {
    // 14:30 UTC on Dec 2 is 9:30 in Toronto (UTC−5) and 23:30 in Tokyo (UTC+9, no daylight
    // saving). Zones whose rules changed in 2026 are avoided here.
    const now = new Date("2026-12-02T14:30:00Z");
    expect(localHour("America/Toronto", now)).toBe(9);
    expect(localHour("Asia/Tokyo", now)).toBe(23);
    expect(localHour("UTC", now)).toBe(14);
  });

  it("follows daylight saving time", () => {
    // In July, Toronto is UTC−4: 13:30 UTC is 9:30.
    expect(localHour("America/Toronto", new Date("2026-07-02T13:30:00Z"))).toBe(
      9,
    );
  });

  it("uses 0 for midnight, not 24", () => {
    expect(localHour("UTC", new Date("2026-12-02T00:10:00Z"))).toBe(0);
  });
});

describe("parseHouseholds", () => {
  it("reads the list", () => {
    expect(
      parseHouseholds([
        { household_id: "h1", time_zone: "America/Toronto" },
        { household_id: "h2", time_zone: "UTC" },
      ]),
    ).toEqual([
      { householdId: "h1", timeZone: "America/Toronto" },
      { householdId: "h2", timeZone: "UTC" },
    ]);
  });

  it.each([[null], [{}], ["x"], [[{ household_id: 1, time_zone: "UTC" }]]])(
    "refuses %j",
    (input) => {
      expect(() => parseHouseholds(input)).toThrow();
    },
  );
});

const device = (id: string) => ({
  id,
  endpoint: `https://web.push.apple.com/Q${id}`,
  p256dh: KEY,
  auth: AUTH,
});

/** A claim for a household whose milk may run out today (bought every 5 days). */
function claimFor(
  runId: string,
  options: { onList?: boolean; devices?: string[] } = {},
) {
  return {
    run_id: runId,
    time_zone: "America/Toronto",
    items: [
      {
        item_id: "milk",
        name: "Milk",
        recent_purchases: [5, 10, 15].map((d) =>
          new Date(Date.UTC(2026, 11, 2 - d, 17)).toISOString(),
        ),
      },
    ],
    open_entries: options.onList ? [{ item_id: "milk", text: null }] : [],
    subscriptions: (options.devices ?? ["a"]).map(device),
  };
}

describe("parseClaim", () => {
  it("reads a claim", () => {
    expect(parseClaim(claimFor("run-1"))).toEqual({
      runId: "run-1",
      timeZone: "America/Toronto",
      items: [
        {
          itemId: "milk",
          name: "Milk",
          purchases: claimFor("run-1").items[0]?.recent_purchases,
        },
      ],
      openEntries: [],
      devices: [device("a")],
    });
  });

  it("is null when the day was already claimed", () => {
    expect(parseClaim(null)).toBeNull();
  });

  it.each([
    ["no run id", { ...claimFor("r"), run_id: 5 }],
    ["items that aren't a list", { ...claimFor("r"), items: {} }],
    [
      "a device that isn't Apple's",
      {
        ...claimFor("r"),
        subscriptions: [{ ...device("a"), endpoint: "https://evil.example/x" }],
      },
    ],
  ])("refuses a claim with %s", (_, input) => {
    expect(() => parseClaim(input)).toThrow();
  });
});

type Call = [string, ...unknown[]];

/** Fake database and push service, recording every call. */
function fakes(
  households: unknown,
  claims: Record<string, unknown>,
  replies: Record<string, number | "throw"> = {},
) {
  const calls: Call[] = [];
  const deps: JobDeps = {
    listHouseholds: async () => {
      calls.push(["list"]);
      return households;
    },
    claim: async (household, day) => {
      calls.push(["claim", household, day]);
      const claim = claims[household];
      if (claim === "throw") throw new Error("claim failed");
      return claim ?? null;
    },
    finish: async (runId, outcome, sent, failed, gone) => {
      calls.push(["finish", runId, outcome, sent, failed, gone]);
    },
    send: async (to, notification) => {
      calls.push(["send", to.id, notification]);
      const reply = replies[to.id] ?? 201;
      if (reply === "throw") throw new Error("offline");
      return reply;
    },
  };
  return { deps, calls };
}

const toronto = (id: string) => ({
  household_id: id,
  time_zone: "America/Toronto",
});
// 9:20 in Toronto on Dec 2.
const MORNING = new Date("2026-12-02T14:20:00Z");

describe("runReminders", () => {
  it("claims the household's local day in its morning, and sends one reminder", async () => {
    const { deps, calls } = fakes([toronto("h1")], { h1: claimFor("run-1") });
    const summary = await runReminders(MORNING, deps);
    expect(calls).toEqual([
      ["list"],
      ["claim", "h1", "2026-12-02"],
      ["send", "a", REMINDER_NOTIFICATION],
      ["finish", "run-1", "sent", 1, 0, []],
    ]);
    expect(summary).toEqual({
      households: 1,
      notMorning: 0,
      alreadyDone: 0,
      nothingToSend: 0,
      sent: 1,
      failed: 0,
    });
  });

  it.each([
    ["before 9", "2026-12-02T13:59:00Z"],
    ["at noon", "2026-12-02T17:00:00Z"],
    ["at night", "2026-12-03T03:00:00Z"],
  ])("does nothing %s", async (_, at) => {
    const { deps, calls } = fakes([toronto("h1")], { h1: claimFor("run-1") });
    const summary = await runReminders(new Date(at), deps);
    expect(calls).toEqual([["list"]]);
    expect(summary.notMorning).toBe(1);
  });

  it("uses each household's own day and morning", async () => {
    // 22:30 UTC on Dec 2 is 11:30 on Dec 3 in Auckland, and 17:30 on Dec 2 in Toronto.
    const { deps, calls } = fakes(
      [
        toronto("toronto"),
        { household_id: "auckland", time_zone: "Pacific/Auckland" },
      ],
      { auckland: claimFor("run-nz") },
    );
    await runReminders(new Date("2026-12-02T22:30:00Z"), deps);
    expect(calls.filter((c) => c[0] === "claim")).toEqual([
      ["claim", "auckland", "2026-12-03"],
    ]);
  });

  it("sends nothing when the day was already claimed", async () => {
    const { deps, calls } = fakes([toronto("h1")], { h1: null });
    const summary = await runReminders(MORNING, deps);
    expect(calls).toEqual([["list"], ["claim", "h1", "2026-12-02"]]);
    expect(summary.alreadyDone).toBe(1);
  });

  it("records nothing to send when nothing is running low", async () => {
    const { deps, calls } = fakes([toronto("h1")], {
      h1: claimFor("run-1", { onList: true }),
    });
    const summary = await runReminders(MORNING, deps);
    expect(calls).toEqual([
      ["list"],
      ["claim", "h1", "2026-12-02"],
      ["finish", "run-1", "nothing", 0, 0, []],
    ]);
    expect(summary.nothingToSend).toBe(1);
  });

  it("sends to every device, and passes on the gone ones", async () => {
    const { deps, calls } = fakes(
      [toronto("h1")],
      { h1: claimFor("run-1", { devices: ["a", "b", "c"] }) },
      { b: 410, c: 429 },
    );
    const summary = await runReminders(MORNING, deps);
    expect(calls.filter((c) => c[0] === "send").map((c) => c[1])).toEqual([
      "a",
      "b",
      "c",
    ]);
    expect(calls.at(-1)).toEqual(["finish", "run-1", "sent", 1, 1, ["b"]]);
    expect(summary.sent).toBe(1);
  });

  it("records a failure when no device got it", async () => {
    const { deps, calls } = fakes(
      [toronto("h1")],
      { h1: claimFor("run-1", { devices: ["a", "b"] }) },
      { a: "throw", b: 500 },
    );
    const summary = await runReminders(MORNING, deps);
    expect(calls.at(-1)).toEqual(["finish", "run-1", "failed", 0, 2, []]);
    expect(summary.failed).toBe(1);
  });

  it("records a failure when every device was gone", async () => {
    const { deps, calls } = fakes(
      [toronto("h1")],
      { h1: claimFor("run-1", { devices: ["a"] }) },
      { a: 410 },
    );
    await runReminders(MORNING, deps);
    expect(calls.at(-1)).toEqual(["finish", "run-1", "failed", 0, 0, ["a"]]);
  });

  it("keeps going when one household fails", async () => {
    const { deps, calls } = fakes([toronto("bad"), toronto("good")], {
      bad: "throw",
      good: claimFor("run-good"),
    });
    const summary = await runReminders(MORNING, deps);
    expect(calls.at(-1)).toEqual(["finish", "run-good", "sent", 1, 0, []]);
    expect(summary).toMatchObject({ households: 2, sent: 1, failed: 1 });
  });

  it("records a failure for a claim it can't read", async () => {
    const { deps, calls } = fakes([toronto("h1")], {
      h1: { ...claimFor("run-1"), items: "broken" },
    });
    const summary = await runReminders(MORNING, deps);
    expect(summary.failed).toBe(1);
    expect(calls.filter((c) => c[0] === "send")).toEqual([]);
  });

  it("skips a household whose time zone isn't supported", async () => {
    const { deps, calls } = fakes(
      [{ household_id: "h1", time_zone: "Mars/Olympus" }],
      {},
    );
    const summary = await runReminders(MORNING, deps);
    expect(calls).toEqual([["list"]]);
    expect(summary.failed).toBe(1);
  });

  it("returns only counts, never names or addresses", async () => {
    const { deps } = fakes([toronto("h1")], { h1: claimFor("run-1") });
    const summary = await runReminders(MORNING, deps);
    expect(JSON.stringify(summary)).not.toMatch(/Milk|https|h1|run-1/);
  });
});
