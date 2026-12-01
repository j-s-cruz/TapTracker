import { describe, expect, it } from "vitest";
import type { PredictionStatus, Runout } from "@taptracker/shared";
import {
  buildItemPredictions,
  describeStatus,
  resolveTimeZone,
  type ItemPurchases,
} from "./predictions";

const TODAY = "2026-11-30";
const NOW = new Date("2026-11-30T18:00:00Z");

const daysAgo = (n: number) =>
  new Date(NOW.getTime() - n * 24 * 60 * 60 * 1000).toISOString();

const item = (name: string, ...boughtDaysAgo: number[]): ItemPurchases => ({
  itemId: `id-${name}`,
  name,
  purchases: boughtDaysAgo.map(daysAgo),
});

const build = (items: ItemPurchases[], timeZone: string | null = "UTC") =>
  buildItemPredictions({ items, savedTimeZone: timeZone, now: NOW });

describe("describeStatus", () => {
  const upcoming: Runout = { day: "2026-12-13", timing: "upcoming" };
  const describeIt = (status: PredictionStatus) =>
    describeStatus(status, TODAY);

  it("says when there isn't enough data, with no date", () => {
    expect(describeIt({ kind: "not-enough-data" })).toEqual({
      habit: "Not enough data yet",
      runout: null,
      badge: null,
    });
  });

  it.each([
    { days: 19, habit: "Bought 19 days apart, once so far" },
    { days: 1, habit: "Bought 1 day apart, once so far" },
  ])("doesn't call one gap of $days a habit", ({ days, habit }) => {
    expect(describeIt({ kind: "one-gap", days, runout: upcoming }).habit).toBe(
      habit,
    );
  });

  it.each([
    { days: 5, habit: "Learning: about every 5 days" },
    { days: 1, habit: "Learning: about every day" },
  ])("says it's learning for $days", ({ days, habit }) => {
    expect(
      describeIt({
        kind: "learning",
        days,
        usesEstimate: false,
        runout: upcoming,
      }).habit,
    ).toBe(habit);
  });

  it.each([
    { days: 7, habit: "Usually bought every 7 days" },
    { days: 1, habit: "Usually bought every day" },
  ])("says usually for $days", ({ days, habit }) => {
    expect(describeIt({ kind: "usual", days, runout: upcoming }).habit).toBe(
      habit,
    );
  });

  it("never shows a starting estimate without saying so", () => {
    expect(describeIt({ kind: "estimate", days: 14, runout: null })).toEqual({
      habit: "May last about 14 days (rough estimate from a national average)",
      runout: null,
      badge: null,
    });
    expect(
      describeIt({
        kind: "learning",
        days: 9,
        usesEstimate: true,
        runout: upcoming,
      }).habit,
    ).toBe(
      "Learning: about every 9 days, from your purchases and a rough national average",
    );
  });

  const usual = (runout: Runout) =>
    describeIt({ kind: "usual", days: 7, runout });

  it("says around for a date that's still ahead", () => {
    expect(usual(upcoming)).toMatchObject({
      runout: "May run out around Dec 13",
      badge: null,
    });
  });

  it("says may run out today", () => {
    expect(usual({ day: TODAY, timing: "today" })).toMatchObject({
      runout: "May run out today",
      badge: "Today",
    });
  });

  it("says an overdue item was expected to run out, not that it has", () => {
    expect(usual({ day: "2026-11-29", timing: "overdue" })).toMatchObject({
      runout: "Expected to run out around Nov 29",
      badge: "Overdue",
    });
  });

  it("adds the year only when it isn't this year", () => {
    expect(usual({ day: "2027-01-04", timing: "upcoming" }).runout).toBe(
      "May run out around Jan 4, 2027",
    );
    expect(usual({ day: "2025-12-31", timing: "overdue" }).runout).toBe(
      "Expected to run out around Dec 31, 2025",
    );
  });
});

describe("buildItemPredictions", () => {
  it("shows every result a purchase history can give", () => {
    const { items } = build([
      item("None"),
      item("One", 2),
      item("Two", 6, 25),
      item("Four", 3, 8, 13, 18),
      item("Five", 8, 15, 22, 29, 36),
    ]);
    expect(
      items.map(({ name, habit, runout, badge }) => ({
        name,
        habit,
        runout,
        badge,
      })),
    ).toEqual([
      {
        name: "Five",
        habit: "Usually bought every 7 days",
        runout: "Expected to run out around Nov 29",
        badge: "Overdue",
      },
      {
        name: "Four",
        habit: "Learning: about every 5 days",
        runout: "May run out around Dec 2",
        badge: null,
      },
      {
        name: "Two",
        habit: "Bought 19 days apart, once so far",
        runout: "May run out around Dec 13",
        badge: null,
      },
      {
        name: "None",
        habit: "Not enough data yet",
        runout: null,
        badge: null,
      },
      { name: "One", habit: "Not enough data yet", runout: null, badge: null },
    ]);
  });

  it("puts the earliest date first, across years, then no date from A to Z", () => {
    const { items } = build([
      item("pears"),
      item("Salt", 1, 61), // Jan 28, 2027
      item("Apples"),
      item("Rice", 5, 15), // Dec 5, 2026
      item("Oats", 30, 40), // Nov 10, 2026
      item("bread"),
    ]);
    expect(items.map((i) => i.name)).toEqual([
      "Oats",
      "Rice",
      "Salt",
      "Apples",
      "bread",
      "pears",
    ]);
  });

  it("sorts items with the same date by name, and doesn't change its input", () => {
    const input = [item("tea", 5, 15), item("Jam", 5, 15), item("Rice", 5, 15)];
    const before = [...input];
    expect(build(input).items.map((i) => i.name)).toEqual([
      "Jam",
      "Rice",
      "tea",
    ]);
    expect(input).toEqual(before);
  });

  it("handles no items", () => {
    expect(build([]).items).toEqual([]);
  });

  it("uses the household's day for purchases, today and the date shown", () => {
    // 11:30 pm on Nov 30 in Toronto, already Dec 1 in UTC.
    const now = new Date("2026-12-01T04:30:00Z");
    const items: ItemPurchases[] = [
      {
        itemId: "milk",
        name: "Milk",
        // Nov 20 and Nov 25, both at 11 pm in Toronto: the next one is Nov 30.
        purchases: ["2026-11-21T04:00:00Z", "2026-11-26T04:00:00Z"],
      },
    ];
    const at = (savedTimeZone: string | null) =>
      buildItemPredictions({ items, savedTimeZone, now });

    expect(at("America/Toronto")).toMatchObject({
      asOf: "Nov 30",
      items: [{ runout: "May run out today", badge: "Today" }],
    });
    expect(at(null)).toMatchObject({
      asOf: "Dec 1",
      items: [{ runout: "May run out today", badge: "Today" }],
    });
  });

  it("still makes predictions, in UTC, when the time zone isn't supported", () => {
    const result = build([item("Rice", 5, 15)], "Mars/Olympus");
    expect(result.timeZoneNote).toBe("unsupported");
    expect(result.items[0]?.runout).toBe("May run out around Dec 5");
  });
});

describe("resolveTimeZone", () => {
  it("uses a supported time zone, with no note", () => {
    expect(resolveTimeZone("America/Toronto")).toEqual({
      timeZone: "America/Toronto",
      note: null,
    });
    expect(resolveTimeZone("UTC")).toEqual({ timeZone: "UTC", note: null });
  });

  it("uses UTC and says why otherwise", () => {
    expect(resolveTimeZone(null)).toEqual({ timeZone: "UTC", note: "not-set" });
    expect(resolveTimeZone("Mars/Olympus")).toEqual({
      timeZone: "UTC",
      note: "unsupported",
    });
  });
});
