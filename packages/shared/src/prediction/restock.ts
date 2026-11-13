// Restock prediction (ADR 0002): an exponentially weighted moving average of the user's own
// restock intervals, blended with a prior from public data while history is thin.

const DAY_MS = 24 * 60 * 60 * 1000;

/** How strongly the newest interval counts against older ones (0–1). */
const RECENCY_WEIGHT = 0.5;

/** Intervals of history needed before the user's own rhythm fully replaces the prior. */
const FULL_TRUST_INTERVALS = 4;

export type RestockInput = {
  /** Times the item was checked off the list as bought (not sticker taps). At least one. */
  purchases: Date[];
  /** Expected days between restocks before any history: package size ÷ typical use. */
  priorDays: number;
  /** Optional upper bound from shelf-life data (e.g. USDA FoodKeeper). */
  shelfLifeDays?: number;
};

export type RestockPrediction = {
  intervalDays: number;
  runoutAt: Date;
  confidence: "prior" | "history";
};

export function predictRestock(input: RestockInput): RestockPrediction {
  const days = uniqueSortedDays(input.purchases);
  const last = days.at(-1);
  if (last === undefined) {
    throw new Error("predictRestock needs at least one purchase");
  }

  const intervals = days.slice(1).map((d, i) => d - (days[i] ?? d));
  let interval = input.priorDays;

  if (intervals.length > 0) {
    const [first, ...rest] = intervals as [number, ...number[]];
    const ewma = rest.reduce(
      (avg, next) => RECENCY_WEIGHT * next + (1 - RECENCY_WEIGHT) * avg,
      first,
    );
    const trust = Math.min(intervals.length / FULL_TRUST_INTERVALS, 1);
    interval = trust * ewma + (1 - trust) * input.priorDays;
  }

  if (input.shelfLifeDays !== undefined) {
    interval = Math.min(interval, input.shelfLifeDays);
  }

  const intervalDays = Math.round(interval * 10) / 10;
  return {
    intervalDays,
    runoutAt: new Date((last + intervalDays) * DAY_MS),
    confidence: intervals.length > 0 ? "history" : "prior",
  };
}

/** Whole UTC days since the epoch, deduplicated (two taps on one day count once) and sorted. */
function uniqueSortedDays(dates: Date[]): number[] {
  const days = new Set(dates.map((d) => Math.floor(d.getTime() / DAY_MS)));
  return [...days].sort((a, b) => a - b);
}
