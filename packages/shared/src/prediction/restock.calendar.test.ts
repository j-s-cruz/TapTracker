import { describe, expect, it } from "vitest";
import { predictRestock } from "./restock";

// ADR 0007 additions: an optional starting estimate, the household's time zone, and
// whole-day results. The original behaviour is covered by restock.test.ts.

const day = (n: number) => new Date(Date.UTC(2026, 0, 1 + n, 12));

/** Bought every `gap` days, `count` times. */
const every = (gap: number, count: number) =>
  Array.from({ length: count }, (_, i) => day(i * gap));

describe("predictRestock without a starting estimate", () => {
  it("makes no prediction from one purchase day", () => {
    expect(predictRestock({ purchases: [day(0)] })).toBeNull();
    expect(predictRestock({ purchases: [day(0), day(0)] })).toBeNull();
  });

  it.each([2, 3, 4, 5])(
    "uses only the household's history with %i purchase days",
    (count) => {
      const result = predictRestock({ purchases: every(8, count) });
      expect(result).toMatchObject({
        intervalDays: 8,
        wholeDays: 8,
        gaps: count - 1,
        confidence: "history",
      });
    },
  );

  it("still counts recent gaps more", () => {
    // Gaps of 10, then 4: 0.5 × 4 + 0.5 × 10 = 7.
    const result = predictRestock({ purchases: [day(0), day(10), day(14)] });
    expect(result?.wholeDays).toBe(7);
    expect(result?.runoutDay).toBe("2026-01-22");
  });

  it("still rejects an empty purchase list", () => {
    expect(() => predictRestock({ purchases: [] })).toThrow();
  });
});

describe("predictRestock with a starting estimate", () => {
  // Bought every 8 days; the estimate says 20.
  it.each([
    { purchaseDays: 1, gaps: 0, days: 20 },
    { purchaseDays: 2, gaps: 1, days: 17 }, // 25% history
    { purchaseDays: 3, gaps: 2, days: 14 }, // 50%
    { purchaseDays: 4, gaps: 3, days: 11 }, // 75%
    { purchaseDays: 5, gaps: 4, days: 8 }, // 100%
    { purchaseDays: 6, gaps: 5, days: 8 },
  ])(
    "gives $days days after $gaps gaps",
    ({ purchaseDays: count, gaps, days }) => {
      const result = predictRestock({
        purchases: every(8, count),
        priorDays: 20,
      });
      expect(result.gaps).toBe(gaps);
      expect(result.wholeDays).toBe(days);
    },
  );
});

describe("predictRestock calendar days", () => {
  it("groups purchases by day in the household's time zone", () => {
    // Nov 29 at 10 am and 8:30 pm in Toronto: two UTC days, one Toronto day.
    const purchases = [
      new Date("2026-11-29T15:00:00Z"),
      new Date("2026-11-30T01:30:00Z"),
    ];
    expect(
      predictRestock({ purchases, timeZone: "America/Toronto" }),
    ).toBeNull();
    expect(predictRestock({ purchases })?.gaps).toBe(1); // UTC by default
  });

  it("counts the run-out date from the purchase date in that time zone", () => {
    const result = predictRestock({
      purchases: [new Date("2026-11-30T01:30:00Z")],
      priorDays: 11,
      timeZone: "America/Toronto",
    });
    expect(result.runoutDay).toBe("2026-12-10");
  });

  it("isn't shifted by clocks changing or the year ending", () => {
    // 11:30 pm in Toronto on Mar 1 and Mar 8, either side of clocks going forward.
    const spring = predictRestock({
      purchases: [
        new Date("2026-03-02T04:30:00Z"),
        new Date("2026-03-09T03:30:00Z"),
      ],
      timeZone: "America/Toronto",
    });
    expect(spring).toMatchObject({ wholeDays: 7, runoutDay: "2026-03-15" });

    // 12:30 am in Toronto on Oct 26 and Nov 2, either side of clocks going back.
    const autumn = predictRestock({
      purchases: [
        new Date("2026-10-26T04:30:00Z"),
        new Date("2026-11-02T05:30:00Z"),
      ],
      timeZone: "America/Toronto",
    });
    expect(autumn).toMatchObject({ wholeDays: 7, runoutDay: "2026-11-09" });

    const newYear = predictRestock({
      purchases: [new Date("2026-12-28T12:00:00Z")],
      priorDays: 7,
    });
    expect(newYear.runoutDay).toBe("2027-01-04");
  });

  it("rejects an unknown time zone", () => {
    expect(() =>
      predictRestock({ purchases: [day(0)], timeZone: "Mars/Olympus" }),
    ).toThrow("Unknown time zone: Mars/Olympus");
  });
});

describe("predictRestock whole days", () => {
  it.each([
    { priorDays: 10.4, wholeDays: 10, runoutDay: "2026-01-11" },
    { priorDays: 10.5, wholeDays: 11, runoutDay: "2026-01-12" },
    // Rounded once: 10.46 → 10, not 10.46 → 10.5 → 11.
    { priorDays: 10.46, wholeDays: 10, runoutDay: "2026-01-11" },
    // Never shorter than one day.
    { priorDays: 0.3, wholeDays: 1, runoutDay: "2026-01-02" },
  ])(
    "shows $priorDays days as $wholeDays, with a matching date",
    ({ priorDays, wholeDays, runoutDay }) => {
      const result = predictRestock({ purchases: [day(0)], priorDays });
      expect(result.wholeDays).toBe(wholeDays);
      expect(result.runoutDay).toBe(runoutDay);
    },
  );

  it("leaves the original decimal results as they were", () => {
    const result = predictRestock({
      purchases: [new Date("2026-01-01T00:00:00Z")],
      priorDays: 10.46,
    });
    expect(result.intervalDays).toBe(10.5);
    expect(result.runoutAt).toEqual(new Date("2026-01-11T12:00:00Z"));
  });
});
