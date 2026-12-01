// Which items count as running low (ADR 0008). Never reads the clock: the caller passes `today`.

import type { PredictionStatus } from "./status";

const DAY_MS = 24 * 60 * 60 * 1000;

/** How many days before its predicted day an item starts to count. */
const DAYS_BEFORE = 2;

/** An item stops once it's overdue by more than its interval, kept between these. */
const MIN_DAYS_OVERDUE = 3;
const MAX_DAYS_OVERDUE = 7;

/**
 * Whether an item may run low soon. It needs at least 3 purchase days and no starting estimate.
 * `today` is "YYYY-MM-DD" in the time zone the status was made with.
 */
export function isRunningLow(status: PredictionStatus, today: string): boolean {
  const fromHistory =
    status.kind === "usual" ||
    (status.kind === "learning" && !status.usesEstimate);
  if (!fromHistory) return false;

  const daysOverdue = dayNumber(today) - dayNumber(status.runout.day);
  const lastDayOverdue = Math.min(
    Math.max(status.days, MIN_DAYS_OVERDUE),
    MAX_DAYS_OVERDUE,
  );
  return daysOverdue >= -DAYS_BEFORE && daysOverdue <= lastDayOverdue;
}

/** "YYYY-MM-DD" as whole days since 1970-01-01, so clocks changing can't affect it. */
function dayNumber(day: string): number {
  return Date.parse(`${day}T00:00:00Z`) / DAY_MS;
}
