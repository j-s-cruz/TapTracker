// The morning reminder job (ADR 0009). Vercel calls it every hour; for each household with
// reminders on, it works out the household's local time, and in its morning (9:00–11:59) claims
// that local day once, works out what's running low with the same rule as the Running low page,
// and sends one generic notification to the household's devices. The database and push service
// are passed in, so this is tested without them.

import { dayCounter, formatDay } from "@taptracker/shared";
import { isSupportedTimeZone } from "../households/settings";
import type { ItemPurchases } from "../items/predictions";
import {
  REMINDER_NOTIFICATION,
  parsePushSubscription,
  sendToAll,
  type Device,
  type Notification,
} from "./push";
import { buildRunningLow, type OpenEntry } from "./running-low";

/** Reminders go out from 9:00 until noon, the household's time. */
const FIRST_HOUR = 9;
const LAST_HOUR = 11;

/**
 * Whether a request carries the schedule's secret. A missing or short secret refuses everything,
 * so the route is never open by mistake.
 */
export function isAuthorized(
  header: string | null,
  secret: string | undefined,
): boolean {
  if (!secret || secret.length < 16 || header === null) return false;
  const expected = `Bearer ${secret}`;
  if (header.length !== expected.length) return false;
  // Compare every character, so the time taken doesn't reveal how much matched.
  let difference = 0;
  for (let i = 0; i < expected.length; i += 1) {
    difference |= header.charCodeAt(i) ^ expected.charCodeAt(i);
  }
  return difference === 0;
}

/** The hour (0–23) in `timeZone` at `now`. */
export function localHour(timeZone: string, now: Date): number {
  const hour = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hour: "numeric",
    hourCycle: "h23",
  })
    .formatToParts(now)
    .find((part) => part.type === "hour")?.value;
  return Number(hour) % 24;
}

export type Household = { householdId: string; timeZone: string };

function record(value: unknown): Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new Error("Expected an object");
  }
  return value as Record<string, unknown>;
}

function list(value: unknown): unknown[] {
  if (!Array.isArray(value)) throw new Error("Expected a list");
  return value;
}

function text(value: unknown): string {
  if (typeof value !== "string") throw new Error("Expected text");
  return value;
}

/** What reminder_households returns. Throws if it isn't that. */
export function parseHouseholds(value: unknown): Household[] {
  return list(value).map((row) => {
    const r = record(row);
    return { householdId: text(r.household_id), timeZone: text(r.time_zone) };
  });
}

export type Claim = {
  runId: string;
  timeZone: string;
  items: ItemPurchases[];
  openEntries: OpenEntry[];
  devices: Device[];
};

/** What claim_reminder returns: null if the day was already claimed. Throws if it isn't that. */
export function parseClaim(value: unknown): Claim | null {
  if (value === null) return null;
  const r = record(value);
  return {
    runId: text(r.run_id),
    timeZone: text(r.time_zone),
    items: list(r.items).map((row) => {
      const item = record(row);
      return {
        itemId: text(item.item_id),
        name: text(item.name),
        purchases: list(item.recent_purchases).map(text),
      };
    }),
    openEntries: list(r.open_entries).map((row) => {
      const entry = record(row);
      return {
        itemId: entry.item_id === null ? null : text(entry.item_id),
        text: entry.text === null ? null : text(entry.text),
      };
    }),
    devices: list(r.subscriptions).map((row) => {
      const device = record(row);
      const parsed = parsePushSubscription({
        endpoint: device.endpoint,
        keys: { p256dh: device.p256dh, auth: device.auth },
      });
      if (!parsed) throw new Error("Not an Apple push subscription");
      return { id: text(device.id), ...parsed };
    }),
  };
}

export type JobDeps = {
  listHouseholds: () => Promise<unknown>;
  claim: (householdId: string, day: string) => Promise<unknown>;
  finish: (
    runId: string,
    outcome: "nothing" | "sent" | "failed",
    sent: number,
    failed: number,
    goneIds: string[],
  ) => Promise<void>;
  send: (device: Device, notification: Notification) => Promise<number>;
};

/** Counts only: no names, items, ids or addresses, so it's safe to log and return. */
export type JobSummary = {
  households: number;
  notMorning: number;
  alreadyDone: number;
  nothingToSend: number;
  sent: number;
  failed: number;
};

/** Run one hour's reminders. Throws only if the household list can't be read. */
export async function runReminders(
  now: Date,
  deps: JobDeps,
): Promise<JobSummary> {
  const households = parseHouseholds(await deps.listHouseholds());
  const summary: JobSummary = {
    households: households.length,
    notMorning: 0,
    alreadyDone: 0,
    nothingToSend: 0,
    sent: 0,
    failed: 0,
  };

  // One at a time: a household has a device or two, and this keeps Apple's limits in mind.
  for (const { householdId, timeZone } of households) {
    if (!isSupportedTimeZone(timeZone)) {
      summary.failed += 1;
      continue;
    }
    const hour = localHour(timeZone, now);
    if (hour < FIRST_HOUR || hour > LAST_HOUR) {
      summary.notMorning += 1;
      continue;
    }

    let claim: Claim | null;
    try {
      claim = parseClaim(
        await deps.claim(householdId, formatDay(dayCounter(timeZone)(now))),
      );
    } catch {
      summary.failed += 1;
      continue;
    }
    if (claim === null) {
      summary.alreadyDone += 1;
      continue;
    }

    try {
      const low = buildRunningLow({
        items: claim.items,
        hiddenItemIds: [],
        openEntries: claim.openEntries,
        savedTimeZone: claim.timeZone,
        now,
      });
      if (low.items.length === 0) {
        await deps.finish(claim.runId, "nothing", 0, 0, []);
        summary.nothingToSend += 1;
        continue;
      }
      const result = await sendToAll(
        claim.devices,
        REMINDER_NOTIFICATION,
        deps.send,
      );
      const outcome = result.sent > 0 ? "sent" : "failed";
      await deps.finish(
        claim.runId,
        outcome,
        result.sent,
        result.failed,
        result.goneIds,
      );
      summary[outcome] += 1;
    } catch {
      summary.failed += 1;
      // Record the day as failed if we can. It stays claimed either way, so nothing is sent twice.
      await deps.finish(claim.runId, "failed", 0, 0, []).catch(() => {});
    }
  }
  return summary;
}
