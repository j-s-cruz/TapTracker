import { describe, expect, it } from "vitest";
import { dayCounter, formatDay } from "./calendar-day";

const dayIn = (timeZone: string, at: string) =>
  formatDay(dayCounter(timeZone)(new Date(at)));

describe("dayCounter and formatDay", () => {
  it("uses the household's date, not the UTC date", () => {
    // 8:30 pm on Nov 29 in Toronto is already Nov 30 in UTC.
    const evening = "2026-11-30T01:30:00Z";
    expect(dayIn("America/Toronto", evening)).toBe("2026-11-29");
    expect(dayIn("UTC", evening)).toBe("2026-11-30");
  });

  it("works for time zones ahead of UTC", () => {
    expect(dayIn("Pacific/Auckland", "2026-11-29T12:00:00Z")).toBe(
      "2026-11-30",
    );
  });

  it("changes date exactly at midnight in the household's time zone", () => {
    expect(dayIn("America/Toronto", "2026-11-30T04:59:59Z")).toBe("2026-11-29");
    expect(dayIn("America/Toronto", "2026-11-30T05:00:00Z")).toBe("2026-11-30");
  });

  it("counts one day across the 23-hour day when clocks go forward", () => {
    const day = dayCounter("America/Toronto");
    const before = day(new Date("2026-03-08T04:30:00Z")); // Mar 7, 11:30 pm
    const after = day(new Date("2026-03-09T03:30:00Z")); // Mar 8, 11:30 pm
    expect(after - before).toBe(1);
  });

  it("keeps both ends of the 25-hour day on one date when clocks go back", () => {
    const day = dayCounter("America/Toronto");
    const start = day(new Date("2026-11-01T04:30:00Z")); // Nov 1, 12:30 am
    const end = day(new Date("2026-11-02T04:30:00Z")); // Nov 1, 11:30 pm
    expect(end).toBe(start);
  });

  it("handles the end of a year and leap days", () => {
    const day = dayCounter("UTC");
    expect(formatDay(day(new Date("2026-12-31T12:00:00Z")) + 1)).toBe(
      "2027-01-01",
    );
    expect(formatDay(day(new Date("2028-02-28T12:00:00Z")) + 1)).toBe(
      "2028-02-29",
    );
  });

  it("rejects an unknown time zone with a clear error", () => {
    expect(() => dayCounter("Mars/Olympus")).toThrow(
      "Unknown time zone: Mars/Olympus",
    );
    expect(() => dayCounter("")).toThrow("Unknown time zone");
  });
});
