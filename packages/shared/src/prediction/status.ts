// What to show for an item's prediction (ADR 0007). Returns data, not text: the app writes the
// sentences. Never reads the clock: the caller passes `now`.

import { dayCounter, formatDay } from "./calendar-day";
import { FULL_TRUST_INTERVALS, predictRestock, toWholeDays } from "./restock";

export type PredictionStatusInput = {
  /** Times the item was checked off as bought, in any order. Can be empty. */
  purchases: Date[];
  /** The item's starting estimate in days, if it has one. */
  priorDays?: number;
  /** The household's time zone. It decides the day of each purchase, and today's date. */
  timeZone: string;
  now: Date;
};

export type Runout = {
  /** "YYYY-MM-DD" in the household's time zone. */
  day: string;
  /** "overdue" means past the predicted day, not that the item has definitely run out. */
  timing: "upcoming" | "today" | "overdue";
};

/** `days` is always a whole number, at least 1. */
export type PredictionStatus =
  | { kind: "not-enough-data" }
  /** Only the starting estimate. There's no date until the first purchase. */
  | { kind: "estimate"; days: number; runout: Runout | null }
  /** Two purchase days and no starting estimate: one gap, not a habit. */
  | { kind: "one-gap"; days: number; runout: Runout }
  /** Fewer than 5 purchase days. `usesEstimate`: partly based on the starting estimate. */
  | { kind: "learning"; days: number; usesEstimate: boolean; runout: Runout }
  /** At least 5 purchase days, based only on the household's history. */
  | { kind: "usual"; days: number; runout: Runout };

export function getPredictionStatus({
  purchases,
  priorDays,
  timeZone,
  now,
}: PredictionStatusInput): PredictionStatus {
  const today = formatDay(dayCounter(timeZone)(now));

  if (purchases.length === 0) {
    return priorDays === undefined
      ? { kind: "not-enough-data" }
      : { kind: "estimate", days: toWholeDays(priorDays), runout: null };
  }

  const prediction = predictRestock({ purchases, priorDays, timeZone });
  if (prediction === null) return { kind: "not-enough-data" };

  const { gaps, wholeDays: days, runoutDay } = prediction;
  const runout = { day: runoutDay, timing: timingOf(runoutDay, today) };
  const usesEstimate = priorDays !== undefined;

  if (gaps === 0) return { kind: "estimate", days, runout };
  if (gaps >= FULL_TRUST_INTERVALS) return { kind: "usual", days, runout };
  if (gaps === 1 && !usesEstimate) return { kind: "one-gap", days, runout };
  return { kind: "learning", days, usesEstimate, runout };
}

/** Both are "YYYY-MM-DD", so they compare in date order. */
function timingOf(runoutDay: string, today: string): Runout["timing"] {
  if (runoutDay === today) return "today";
  return runoutDay < today ? "overdue" : "upcoming";
}
