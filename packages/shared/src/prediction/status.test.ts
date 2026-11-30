import { describe, expect, it } from "vitest";
import { getPredictionStatus } from "./status";

const day = (n: number) => new Date(Date.UTC(2026, 0, 1 + n, 12));

/** Bought every `gap` days, `count` times. */
const every = (gap: number, count: number) =>
  Array.from({ length: count }, (_, i) => day(i * gap));

/** Status in UTC as of the first day, so every date is still ahead. */
const status = (purchases: Date[], priorDays?: number) =>
  getPredictionStatus({ purchases, priorDays, timeZone: "UTC", now: day(0) });

describe("getPredictionStatus without a starting estimate", () => {
  it.each([0, 1])("has too little data with %i purchase days", (count) => {
    expect(status(every(8, count))).toEqual({ kind: "not-enough-data" });
  });

  it("reports a single gap as just that", () => {
    expect(status(every(19, 2))).toEqual({
      kind: "one-gap",
      days: 19,
      runout: { day: "2026-02-08", timing: "upcoming" },
    });
  });

  it.each([3, 4])("is still learning with %i purchase days", (count) => {
    expect(status(every(8, count))).toMatchObject({
      kind: "learning",
      days: 8,
      usesEstimate: false,
    });
  });

  it.each([5, 6])("says usual with %i purchase days", (count) => {
    expect(status(every(8, count))).toMatchObject({ kind: "usual", days: 8 });
  });
});

describe("getPredictionStatus with a starting estimate", () => {
  it("shows the estimate without a date before the first purchase", () => {
    expect(status([], 11)).toEqual({
      kind: "estimate",
      days: 11,
      runout: null,
    });
  });

  it("shows whole days, at least one, before the first purchase", () => {
    expect(status([], 10.46)).toMatchObject({ days: 10 });
    expect(status([], 0.3)).toMatchObject({ days: 1 });
  });

  it("adds a date after the first purchase", () => {
    expect(status([day(0)], 11)).toEqual({
      kind: "estimate",
      days: 11,
      runout: { day: "2026-01-12", timing: "upcoming" },
    });
  });

  it.each([
    { count: 2, days: 17 },
    { count: 3, days: 14 },
    { count: 4, days: 11 },
  ])(
    "says it's still using the estimate with $count purchase days",
    ({ count, days }) => {
      expect(status(every(8, count), 20)).toMatchObject({
        kind: "learning",
        days,
        usesEstimate: true,
      });
    },
  );

  it("says usual, with no estimate involved, from 5 purchase days", () => {
    const withEstimate = status(every(8, 5), 20);
    expect(withEstimate).toMatchObject({ kind: "usual", days: 8 });
    expect(withEstimate).toEqual(status(every(8, 5)));
  });
});

describe("getPredictionStatus purchases", () => {
  it("counts days, not check-offs", () => {
    const sameDay = Array.from({ length: 5 }, () => day(0));
    expect(status(sameDay)).toEqual({ kind: "not-enough-data" });
  });

  it("ignores order, changes nothing and gives the same answer each time", () => {
    const purchases = [day(16), day(0), day(8), day(8)];
    const before = [...purchases];
    const first = status(purchases);
    expect(first).toEqual(status(every(8, 3)));
    expect(status(purchases)).toEqual(first);
    expect(purchases).toEqual(before);
  });

  it("drops the date when the only check-off is undone", () => {
    expect(status([day(0)], 11)).toMatchObject({
      runout: { day: "2026-01-12" },
    });
    expect(status([], 11)).toMatchObject({ runout: null });
    expect(status([])).toEqual({ kind: "not-enough-data" });
  });

  it("goes back a step when the latest check-off is undone", () => {
    const bought = every(8, 5);
    expect(status(bought).kind).toBe("usual");
    expect(status(bought.slice(0, -1)).kind).toBe("learning");
  });
});

describe("getPredictionStatus timing", () => {
  // Bought at 8:30 pm on Nov 29 in Toronto, estimated to last 11 days: Dec 10.
  const at = (now: string, timeZone = "America/Toronto") => {
    const result = getPredictionStatus({
      purchases: [new Date("2026-11-30T01:30:00Z")],
      priorDays: 11,
      timeZone,
      now: new Date(now),
    });
    return result.kind === "not-enough-data" ? null : result.runout;
  };

  it.each([
    { when: "the day before", now: "2026-12-09T17:00:00Z", timing: "upcoming" },
    {
      when: "just before that day starts",
      now: "2026-12-10T04:59:59Z",
      timing: "upcoming",
    },
    {
      when: "as that day starts",
      now: "2026-12-10T05:00:00Z",
      timing: "today",
    },
    {
      when: "just before that day ends",
      now: "2026-12-11T04:59:59Z",
      timing: "today",
    },
    {
      when: "as the next day starts",
      now: "2026-12-11T05:00:00Z",
      timing: "overdue",
    },
  ])("is $timing $when", ({ now, timing }) => {
    expect(at(now)).toEqual({ day: "2026-12-10", timing });
  });

  it("is overdue across the end of a year", () => {
    expect(at("2027-01-02T17:00:00Z")?.timing).toBe("overdue");
  });

  it("regroups the purchase and today when the time zone changes", () => {
    const now = "2026-12-11T04:59:59Z";
    expect(at(now)).toEqual({ day: "2026-12-10", timing: "today" });
    expect(at(now, "UTC")).toEqual({ day: "2026-12-11", timing: "today" });
  });

  it("rejects an unknown time zone, even with no purchases", () => {
    expect(() =>
      getPredictionStatus({
        purchases: [],
        timeZone: "Mars/Olympus",
        now: day(0),
      }),
    ).toThrow("Unknown time zone: Mars/Olympus");
  });
});
