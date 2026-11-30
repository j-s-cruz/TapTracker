// Restock prediction (ADR 0002, ADR 0007): an exponentially weighted moving average of the
// household's own restock intervals, blended with a starting estimate (the prior), if there is
// one, while history is thin.

import { dayCounter, formatDay } from "./calendar-day";

const DAY_MS = 24 * 60 * 60 * 1000;

/** How strongly the newest interval counts against older ones (0–1). */
const RECENCY_WEIGHT = 0.5;

/** Intervals of history needed before the user's own rhythm fully replaces the prior. */
export const FULL_TRUST_INTERVALS = 4;

export type RestockInput = {
  /** Times the item was checked off the list as bought (not sticker taps). At least one. */
  purchases: Date[];
  /** Expected days between restocks before any history, if there's a starting estimate. */
  priorDays?: number;
  /** Optional upper bound on the interval. The app doesn't use it (ADR 0007). */
  shelfLifeDays?: number;
  /** The household's time zone, which decides the day of each purchase. Default: UTC. */
  timeZone?: string;
};

export type RestockPrediction = {
  /** The interval to one decimal place. To show it, use `wholeDays`. */
  intervalDays: number;
  /** Based on `intervalDays`, as a moment in UTC. To show a date, use `runoutDay`. */
  runoutAt: Date;
  confidence: "prior" | "history";
  /** Intervals between purchase days. Decides the wording, not `confidence` (ADR 0007). */
  gaps: number;
  /** The interval in whole days, at least 1. */
  wholeDays: number;
  /** The last purchase day plus `wholeDays`, as "YYYY-MM-DD" in the household's time zone. */
  runoutDay: string;
};

/**
 * Predict when an item runs out. With no starting estimate, it uses history alone, and returns
 * null when there's only one purchase day. Throws if there are no purchases.
 */
export function predictRestock(
  input: RestockInput & { priorDays: number },
): RestockPrediction;
export function predictRestock(input: RestockInput): RestockPrediction | null;
export function predictRestock(input: RestockInput): RestockPrediction | null {
  const days = uniqueSortedDays(input.purchases, input.timeZone ?? "UTC");
  const last = days.at(-1);
  if (last === undefined) {
    throw new Error("predictRestock needs at least one purchase");
  }

  const intervals = days.slice(1).map((d, i) => d - (days[i] ?? d));
  let interval = blend(intervals, input.priorDays);
  if (interval === null) return null;

  if (input.shelfLifeDays !== undefined) {
    interval = Math.min(interval, input.shelfLifeDays);
  }

  const intervalDays = Math.round(interval * 10) / 10;
  const wholeDays = toWholeDays(interval);
  return {
    intervalDays,
    runoutAt: new Date((last + intervalDays) * DAY_MS),
    confidence: intervals.length > 0 ? "history" : "prior",
    gaps: intervals.length,
    wholeDays,
    runoutDay: formatDay(last + wholeDays),
  };
}

/** Days as people see them: a whole number, at least 1. */
export function toWholeDays(days: number): number {
  return Math.max(1, Math.round(days));
}

/** The moving average of `intervals`, blended with the prior if there is one. */
function blend(
  intervals: number[],
  priorDays: number | undefined,
): number | null {
  const [first, ...rest] = intervals;
  if (first === undefined) return priorDays ?? null;

  const ewma = rest.reduce(
    (avg, next) => RECENCY_WEIGHT * next + (1 - RECENCY_WEIGHT) * avg,
    first,
  );
  if (priorDays === undefined) return ewma;

  const trust = Math.min(intervals.length / FULL_TRUST_INTERVALS, 1);
  return trust * ewma + (1 - trust) * priorDays;
}

/** Calendar days in `timeZone`, deduplicated (two purchases on one day count once) and sorted. */
function uniqueSortedDays(dates: Date[], timeZone: string): number[] {
  return [...new Set(dates.map(dayCounter(timeZone)))].sort((a, b) => a - b);
}
