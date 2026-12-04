import "server-only";
import { after } from "next/server";
import { createAnonClient } from "@/lib/supabase/anon";
import { runAddedNotifications, type AddedSummary } from "./added";
import { cleanKey } from "./push-errors";
import { pushConfigured, sendWebPush } from "./push-send";

// Sending "added to your list" notifications (ADR 0011). The database is reached only through
// claim_added_notifications, with the reminder job's key; Supabase's secret key isn't used.

/** Wait this long after an add, so adds made around the same time go out together. */
const WAIT_MS = 60_000;

/** "Milk was added" is stale by evening: drop it if it can't be delivered within 6 hours. */
const ADDED_TTL_SECONDS = 6 * 60 * 60;

/**
 * Claim what's waiting and send it. Null when push or the job key isn't set up (nothing to do).
 * Throws if the claim fails.
 */
export async function sendAddedNotifications(): Promise<AddedSummary | null> {
  const key = cleanKey(process.env.REMINDER_JOB_KEY);
  if (!key || !pushConfigured()) return null;

  const supabase = createAnonClient();
  return runAddedNotifications({
    claim: async () => {
      const { data, error } = await supabase.rpc("claim_added_notifications", {
        key,
      });
      if (error) throw new Error(`claim_added_notifications: ${error.code}`);
      return data;
    },
    // No topic: each one names different items, so none may replace another.
    send: (device, notification) =>
      sendWebPush(device, notification, ADDED_TTL_SECONDS, undefined, null),
  });
}

/**
 * Call after something was added to a list: after the response is sent, wait about a minute,
 * then send what's waiting. The hourly job sends anything this misses. Never throws.
 */
export function notifyAddedSoon(): void {
  after(async () => {
    await new Promise((resolve) => setTimeout(resolve, WAIT_MS));
    try {
      const summary = await sendAddedNotifications();
      if (summary === null) {
        console.warn(
          "Added notifications aren't set up: the job key or push keys are missing.",
        );
      } else if (summary.devices > 0) {
        console.log("Added notifications:", summary);
      }
    } catch (error) {
      console.error(
        "Added notifications failed:",
        error instanceof Error ? error.message : error,
      );
    }
  });
}
