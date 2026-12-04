// "Added to your list" notifications (ADR 0011): what they say and how one round is sent. The
// database decides who hears about what (claim_added_notifications); this groups each device's
// names into one notification. The claim and push service are passed in, so it's tested without
// them.

import {
  parsePushSubscription,
  sendToAll,
  type Device,
  type Notification,
} from "./push";

/** Its own tag, so an "added" notification never replaces a morning reminder on screen. */
export const ADDED_TAG = "taptracker-added";

/** Long one-offs are cut to this many characters, so the Lock Screen shows the start. */
const MAX_NAME = 40;

function shorten(name: string): string {
  const clean = name.trim().replace(/\s+/g, " ");
  return clean.length > MAX_NAME ? `${clean.slice(0, MAX_NAME - 1)}…` : clean;
}

/**
 * "Milk was added to your list.", "Milk and Eggs were added…" or "Milk, Eggs and 3 more were
 * added…". Each name once, ignoring case. Tapping it opens the list.
 */
export function describeAdded(names: string[]): Notification {
  const seen = new Set<string>();
  const unique: string[] = [];
  for (const name of names) {
    const short = shorten(name);
    const key = short.toLowerCase();
    if (short && !seen.has(key)) {
      seen.add(key);
      unique.push(short);
    }
  }
  const [first = "", second, ...rest] = unique;
  const body =
    second === undefined
      ? `${first} was added to your list.`
      : rest.length === 0
        ? `${first} and ${second} were added to your list.`
        : `${first}, ${second} and ${rest.length} more were added to your list.`;
  return { title: "TapTracker", body, url: "/", tag: ADDED_TAG };
}

export type AddedDevice = { device: Device; names: string[] };

function record(value: unknown): Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new Error("Expected an object");
  }
  return value as Record<string, unknown>;
}

function text(value: unknown): string {
  if (typeof value !== "string") throw new Error("Expected text");
  return value;
}

/** What claim_added_notifications returns. Throws if it isn't that. */
export function parseAddedClaim(value: unknown): AddedDevice[] {
  if (!Array.isArray(value)) throw new Error("Expected a list");
  return value.map((row) => {
    const r = record(row);
    const parsed = parsePushSubscription({
      endpoint: r.endpoint,
      keys: { p256dh: r.p256dh, auth: r.auth },
    });
    if (!parsed) throw new Error("Not an Apple push subscription");
    if (!Array.isArray(r.names)) throw new Error("Expected a list of names");
    return {
      device: { id: text(r.subscription_id), ...parsed },
      names: r.names.map(text),
    };
  });
}

export type AddedDeps = {
  /** claim_added_notifications, with the job key. */
  claim: () => Promise<unknown>;
  send: (device: Device, notification: Notification) => Promise<number>;
};

/** Counts only: no names or addresses, so it's safe to log. */
export type AddedSummary = {
  devices: number;
  sent: number;
  gone: number;
  failed: number;
};

/**
 * Claim what's waiting and send each device one notification with its names. Gone devices are
 * only counted: the morning job removes them (ADR 0009). Throws only if the claim fails.
 */
export async function runAddedNotifications(
  deps: AddedDeps,
): Promise<AddedSummary> {
  const claimed = parseAddedClaim(await deps.claim());
  const summary: AddedSummary = { devices: 0, sent: 0, gone: 0, failed: 0 };
  for (const { device, names } of claimed) {
    if (names.length === 0) continue;
    summary.devices += 1;
    const result = await sendToAll([device], describeAdded(names), deps.send);
    summary.sent += result.sent;
    summary.gone += result.goneIds.length;
    summary.failed += result.failed;
  }
  return summary;
}
