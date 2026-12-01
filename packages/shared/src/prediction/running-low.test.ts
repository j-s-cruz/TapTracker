import { describe, expect, it } from "vitest";
import { isRunningLow } from "./running-low";
import { getPredictionStatus, type PredictionStatus } from "./status";

const DAY_MS = 24 * 60 * 60 * 1000;
const RUNOUT = "2026-12-10";

/** `RUNOUT` plus this many days, as "YYYY-MM-DD". */
const daysAfterRunout = (n: number) =>
  new Date(Date.parse(RUNOUT) + n * DAY_MS).toISOString().slice(0, 10);

const usual = (days: number): PredictionStatus => ({
  kind: "usual",
  days,
  // isRunningLow works from the day, not from this.
  runout: { day: RUNOUT, timing: "upcoming" },
});

describe("isRunningLow", () => {
  it.each([
    { when: "3 days before", offset: -3, low: false },
    { when: "2 days before", offset: -2, low: true },
    { when: "the day before", offset: -1, low: true },
    { when: "on the day", offset: 0, low: true },
    { when: "the day after", offset: 1, low: true },
  ])("is $low $when", ({ offset, low }) => {
    expect(isRunningLow(usual(5), daysAfterRunout(offset))).toBe(low);
  });

  it.each([
    { days: 1, lastDay: 3 }, // never less than 3
    { days: 3, lastDay: 3 },
    { days: 4, lastDay: 4 },
    { days: 5, lastDay: 5 },
    { days: 7, lastDay: 7 },
    { days: 8, lastDay: 7 }, // never more than 7
    { days: 30, lastDay: 7 },
  ])(
    "bought every $days days, it stops once over $lastDay days overdue",
    ({ days, lastDay }) => {
      expect(isRunningLow(usual(days), daysAfterRunout(lastDay))).toBe(true);
      expect(isRunningLow(usual(days), daysAfterRunout(lastDay + 1))).toBe(
        false,
      );
    },
  );

  it("counts days across the end of a year and a leap day", () => {
    const on = (day: string): PredictionStatus => ({
      kind: "usual",
      days: 5,
      runout: { day, timing: "upcoming" },
    });
    expect(isRunningLow(on("2027-01-01"), "2026-12-29")).toBe(false);
    expect(isRunningLow(on("2027-01-01"), "2026-12-30")).toBe(true);
    expect(isRunningLow(on("2026-12-29"), "2027-01-03")).toBe(true);
    expect(isRunningLow(on("2026-12-29"), "2027-01-04")).toBe(false);
    // 2028-02-29 is between these.
    expect(isRunningLow(on("2028-03-01"), "2028-02-27")).toBe(false);
    expect(isRunningLow(on("2028-03-01"), "2028-02-28")).toBe(true);
  });

  it("counts an item it's still learning, from the household's history only", () => {
    const learning = (usesEstimate: boolean): PredictionStatus => ({
      kind: "learning",
      days: 5,
      usesEstimate,
      runout: { day: RUNOUT, timing: "today" },
    });
    expect(isRunningLow(learning(false), RUNOUT)).toBe(true);
    expect(isRunningLow(learning(true), RUNOUT)).toBe(false);
  });

  it.each<PredictionStatus>([
    { kind: "not-enough-data" },
    { kind: "one-gap", days: 5, runout: { day: RUNOUT, timing: "today" } },
    { kind: "estimate", days: 5, runout: { day: RUNOUT, timing: "today" } },
    { kind: "estimate", days: 5, runout: null },
  ])("never counts $kind", (status) => {
    expect(isRunningLow(status, RUNOUT)).toBe(false);
  });

  it("needs check-offs on 3 different days", () => {
    const now = new Date("2026-12-10T12:00:00Z");
    const low = (...days: string[]) =>
      isRunningLow(
        getPredictionStatus({
          purchases: days.map((d) => new Date(`${d}T12:00:00Z`)),
          timeZone: "UTC",
          now,
        }),
        RUNOUT,
      );
    expect(low("2026-12-05")).toBe(false);
    expect(low("2026-11-30", "2026-12-05")).toBe(false);
    expect(low("2026-11-30", "2026-12-05", "2026-12-05")).toBe(false);
    expect(low("2026-11-25", "2026-11-30", "2026-12-05")).toBe(true);
  });
});
