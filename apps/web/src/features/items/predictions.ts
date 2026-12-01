// What the Items page says about each item (ADR 0007). The calculation is in packages/shared;
// this adds the words, dates and order. It never reads the clock: the caller passes `now`.

import {
  dayCounter,
  formatDay,
  getPredictionStatus,
  type PredictionStatus,
} from "@taptracker/shared";
import { isSupportedTimeZone } from "../households/settings";

export type ItemPurchases = {
  itemId: string;
  name: string;
  /** When it was checked off as bought (ISO times). */
  purchases: string[];
};

/** Why the page uses UTC; null when it uses the household's time zone. */
export type TimeZoneNote = "not-set" | "unsupported" | null;

export type StatusText = {
  /** How often it's bought, or that there isn't enough data. */
  habit: string;
  /** When it may run out; null without a date. */
  runout: string | null;
  badge: "Overdue" | "Today" | null;
};

export type ItemPrediction = StatusText & { itemId: string; name: string };

export type ItemPredictions = {
  /** The day the predictions are for, e.g. "Nov 30". */
  asOf: string;
  timeZoneNote: TimeZoneNote;
  items: ItemPrediction[];
};

/**
 * Predict every item, or only those `include` accepts: earliest run-out date first, then items
 * without a date by name. `include` gets today as "YYYY-MM-DD", in the same time zone.
 */
export function buildItemPredictions({
  items,
  savedTimeZone,
  now,
  include = () => true,
}: {
  items: ItemPurchases[];
  savedTimeZone: string | null;
  now: Date;
  include?: (status: PredictionStatus, today: string) => boolean;
}): ItemPredictions {
  const { timeZone, note } = resolveTimeZone(savedTimeZone);
  const today = formatDay(dayCounter(timeZone)(now));

  const predicted = items
    .map(({ itemId, name, purchases }) => {
      const status = getPredictionStatus({
        purchases: purchases.map((at) => new Date(at)),
        timeZone,
        now,
      });
      return { itemId, name, status, runoutDay: runoutOf(status)?.day ?? null };
    })
    .filter(({ status }) => include(status, today))
    .sort(
      (a, b) =>
        compareDays(a.runoutDay, b.runoutDay) ||
        a.name.localeCompare(b.name, "en", { sensitivity: "base" }),
    );

  return {
    asOf: formatDate(today, today),
    timeZoneNote: note,
    items: predicted.map(({ itemId, name, status }) => ({
      itemId,
      name,
      ...describeStatus(status, today),
    })),
  };
}

/** The time zone to use. A missing or unsupported one can't stop the page: it uses UTC. */
export function resolveTimeZone(saved: string | null): {
  timeZone: string;
  note: TimeZoneNote;
} {
  if (saved === null) return { timeZone: "UTC", note: "not-set" };
  return isSupportedTimeZone(saved)
    ? { timeZone: saved, note: null }
    : { timeZone: "UTC", note: "unsupported" };
}

/** A status in words. `today` is "YYYY-MM-DD" in the same time zone as the status. */
export function describeStatus(
  status: PredictionStatus,
  today: string,
): StatusText {
  const runout = runoutOf(status);
  return {
    habit: describeHabit(status),
    runout: runout && describeRunout(runout, today),
    badge:
      runout?.timing === "overdue"
        ? "Overdue"
        : runout?.timing === "today"
          ? "Today"
          : null,
  };
}

function describeHabit(status: PredictionStatus): string {
  switch (status.kind) {
    case "not-enough-data":
      return "Not enough data yet";
    case "one-gap":
      return `Bought ${count(status.days)} apart, once so far`;
    case "learning":
      return status.usesEstimate
        ? `Learning: about ${every(status.days)}, from your purchases and a rough national average`
        : `Learning: about ${every(status.days)}`;
    case "usual":
      return `Usually bought ${every(status.days)}`;
    // No item has a starting estimate yet (M3 task 7), but one must never look like a habit.
    case "estimate":
      return `May last about ${count(status.days)} (rough estimate from a national average)`;
  }
}

type Runout = NonNullable<ReturnType<typeof runoutOf>>;

function runoutOf(status: PredictionStatus) {
  return status.kind === "not-enough-data" ? null : status.runout;
}

/** "Expected", not "ran out": overdue only means the predicted day has passed. */
function describeRunout({ day, timing }: Runout, today: string): string {
  if (timing === "today") return "May run out today";
  const date = formatDate(day, today);
  return timing === "overdue"
    ? `Expected to run out around ${date}`
    : `May run out around ${date}`;
}

function count(days: number): string {
  return days === 1 ? "1 day" : `${days} days`;
}

function every(days: number): string {
  return days === 1 ? "every day" : `every ${days} days`;
}

/** Days are "YYYY-MM-DD", so they compare in date order. No date comes last. */
function compareDays(a: string | null, b: string | null): number {
  if (a === b) return 0;
  if (a === null) return 1;
  if (b === null) return -1;
  return a < b ? -1 : 1;
}

// Dates, not times, so always UTC. Made once, because making one is slow.
const THIS_YEAR = new Intl.DateTimeFormat("en-US", {
  timeZone: "UTC",
  month: "short",
  day: "numeric",
});
const ANOTHER_YEAR = new Intl.DateTimeFormat("en-US", {
  timeZone: "UTC",
  month: "short",
  day: "numeric",
  year: "numeric",
});

/** "Dec 13", with the year only if it isn't this year. */
function formatDate(day: string, today: string): string {
  const format =
    day.slice(0, 4) === today.slice(0, 4) ? THIS_YEAR : ANOTHER_YEAR;
  return format.format(new Date(`${day}T00:00:00Z`));
}
