// Web push reminders (ADR 0009): what a notification says, which subscriptions are accepted,
// what Apple's replies mean, and what the reminder card shows. Pure functions, no browser or
// server APIs, so they're tested directly.

import { dayCounter, formatDay } from "@taptracker/shared";

export type Notification = {
  title: string;
  body: string;
  url: string;
  /** Notifications with the same tag replace each other on screen (see public/sw.js). */
  tag?: string;
};

/** Never names items or counts: anyone who sees the phone sees this. */
export const REMINDER_NOTIFICATION: Notification = {
  title: "TapTracker",
  body: "Some items may be running low. Tap to check.",
  url: "/running-low",
  tag: "taptracker-reminder",
};

export const TEST_NOTIFICATION: Notification = {
  title: "TapTracker",
  body: "Test notification: reminders work on this device.",
  url: "/running-low",
  tag: "taptracker-reminder",
};

/** A base64url string, such as a public push key, as bytes. Works in browsers and Node. */
export function base64UrlToBytes(text: string): Uint8Array<ArrayBuffer> {
  const base64 = text.replace(/-/g, "+").replace(/_/g, "/");
  const binary = atob(base64 + "=".repeat((4 - (base64.length % 4)) % 4));
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

export type PushSubscriptionInput = {
  endpoint: string;
  p256dh: string;
  auth: string;
};

// The same rules as the database's save_push_subscription: Apple's push service only.
const APPLE_ENDPOINT =
  /^https:\/\/[a-z0-9-]+(\.[a-z0-9-]+)*\.push\.apple\.com\/[A-Za-z0-9_./:%~=+-]+$/;
const P256DH = /^[A-Za-z0-9_-]{86,88}={0,2}$/;
const AUTH = /^[A-Za-z0-9_-]{21,24}={0,2}$/;

function field(value: unknown, name: string): unknown {
  return typeof value === "object" && value !== null && name in value
    ? (value as Record<string, unknown>)[name]
    : undefined;
}

/** A browser's PushSubscription as JSON, if it's one of Apple's. Otherwise null. */
export function parsePushSubscription(
  input: unknown,
): PushSubscriptionInput | null {
  const endpoint = field(input, "endpoint");
  const keys = field(input, "keys");
  const p256dh = field(keys, "p256dh");
  const auth = field(keys, "auth");
  if (
    typeof endpoint !== "string" ||
    endpoint.length > 2048 ||
    !APPLE_ENDPOINT.test(endpoint) ||
    typeof p256dh !== "string" ||
    !P256DH.test(p256dh) ||
    typeof auth !== "string" ||
    !AUTH.test(auth)
  ) {
    return null;
  }
  return { endpoint, p256dh, auth };
}

/**
 * What a push service's reply means. 410 is Apple's "expired"; 404 is the web push standard's
 * (RFC 8030). Anything else that isn't success is a failure to try again later.
 */
export function classifyPushStatus(status: number): "sent" | "gone" | "failed" {
  if (status >= 200 && status < 300) return "sent";
  if (status === 404 || status === 410) return "gone";
  return "failed";
}

export type Device = PushSubscriptionInput & { id: string };

export type SendResult = { sent: number; failed: number; goneIds: string[] };

/**
 * Send one notification to each device, one at a time. `send` returns the push service's status
 * code; an error counts as a failure. Gone devices are listed, to be removed.
 */
export async function sendToAll(
  devices: Device[],
  notification: Notification,
  send: (device: Device, notification: Notification) => Promise<number>,
): Promise<SendResult> {
  const result: SendResult = { sent: 0, failed: 0, goneIds: [] };
  for (const device of devices) {
    let status = 0;
    try {
      status = await send(device, notification);
    } catch {
      status = 0;
    }
    const outcome = classifyPushStatus(status);
    if (outcome === "sent") result.sent += 1;
    else if (outcome === "gone") result.goneIds.push(device.id);
    else result.failed += 1;
  }
  return result;
}

export type CardInput = {
  /** The server has a public push key. */
  configured: boolean;
  /** This browser has service workers and push. */
  supported: boolean;
  /** Opened from the Home Screen. */
  standalone: boolean;
  timeZoneSet: boolean;
  permission: "default" | "granted" | "denied";
  /** This device's reminders are on, for the person signed in. */
  onHere: boolean;
};

export type CardState =
  | "not-configured"
  | "install"
  | "unsupported"
  | "denied"
  | "no-time-zone"
  | "on"
  | "off";

/** Which version of the reminder card to show. */
export function reminderCardState(input: CardInput): CardState {
  if (!input.configured) return "not-configured";
  if (!input.supported) return input.standalone ? "unsupported" : "install";
  if (input.permission === "denied") return "denied";
  if (input.onHere) return "on";
  if (!input.timeZoneSet) return "no-time-zone";
  return "off";
}

/** Who turned reminders on for this device, as recorded on it when they did. */
export type StoredOwner = { userId: string; subscriptionId: string };

/**
 * Whether the browser's subscription belongs to the person signed in. A subscription someone else
 * made, or that nobody recorded, is never taken over: the app removes it from the browser, and
 * this person turns reminders on themselves (ADR 0009).
 */
export function deviceOwnership({
  browserEndpoint,
  stored,
  currentUserId,
  mySubscriptionIds,
}: {
  browserEndpoint: string | null;
  stored: StoredOwner | null;
  currentUserId: string;
  /** The person's own saved subscriptions, from the database. */
  mySubscriptionIds: string[];
}): "none" | "mine" | "lost" | "someone-else" {
  if (browserEndpoint === null) return "none";
  if (stored === null || stored.userId !== currentUserId) {
    return "someone-else";
  }
  return mySubscriptionIds.includes(stored.subscriptionId) ? "mine" : "lost";
}

export type LastRun = {
  claimedAt: string;
  outcome: string | null;
  sent: number;
};

// Dates, not times, so always UTC. Made once, because making one is slow.
const SHORT_DATE = new Intl.DateTimeFormat("en-US", {
  timeZone: "UTC",
  month: "short",
  day: "numeric",
});

/** The household's latest reminder check in words, or null before the first one. */
export function describeLastCheck(
  run: LastRun | null,
  now: Date,
  timeZone: string,
): string | null {
  if (run === null) return null;
  const day = dayCounter(timeZone);
  const daysAgo = day(now) - day(new Date(run.claimedAt));
  const when =
    daysAgo === 0
      ? "today"
      : daysAgo === 1
        ? "yesterday"
        : SHORT_DATE.format(
            new Date(`${formatDay(day(new Date(run.claimedAt)))}T00:00:00Z`),
          );
  switch (run.outcome) {
    case "sent":
      return `Last reminder: ${when}.`;
    case "nothing":
      return `Last checked ${when}. There was nothing to send.`;
    case "failed":
      return `The last check, ${when}, couldn't send. TapTracker will try again tomorrow.`;
    default:
      return `Checking ${when}…`;
  }
}

/**
 * Whether "Also tell me when items are added" is on for this device (ADR 0011): on by default,
 * off if its subscription is one the person turned it off for. A device with no subscription of
 * theirs gets nothing.
 */
export function addedOnHere(
  subscriptionId: string | null,
  addedOffIds: string[],
): boolean {
  return subscriptionId !== null && !addedOffIds.includes(subscriptionId);
}
