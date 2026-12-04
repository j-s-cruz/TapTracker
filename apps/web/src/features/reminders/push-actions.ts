"use server";

import { refresh } from "next/cache";
import { isUuid } from "@/features/list/input";
import { createClient } from "@/lib/supabase/server";
import { TEST_NOTIFICATION, parsePushSubscription, sendToAll } from "./push";
import { describeSendFailure, type SendFailure } from "./push-errors";
import { pushConfigured, sendWebPush } from "./push-send";

// Turning reminders on and off for this device, and sending a test (ADR 0009). The database
// functions act only on the caller's own subscriptions; the session is checked here first.

type Failure = { ok: false; error: string };

const SIGNED_OUT: Failure = {
  ok: false,
  error: "You've been signed out. Reload the page to sign in again.",
};
const FAILED: Failure = {
  ok: false,
  error: "Something went wrong. Try again.",
};

async function signedInClient() {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  return data?.claims?.sub ? supabase : null;
}

/** Save this device's push subscription. Its id comes back to record who turned it on. */
export async function saveReminderDevice(
  subscription: unknown,
): Promise<{ ok: true; subscriptionId: string } | Failure> {
  const parsed = parsePushSubscription(subscription);
  if (!parsed) {
    return {
      ok: false,
      error: "Reminders work only in TapTracker on an iPhone or iPad.",
    };
  }
  const supabase = await signedInClient();
  if (!supabase) return SIGNED_OUT;

  const { data, error } = await supabase.rpc("save_push_subscription", parsed);
  if (error) return FAILED;
  refresh();
  return { ok: true, subscriptionId: data };
}

/** Turn reminders off for this device. Someone else's device is left alone. */
export async function removeReminderDevice(
  endpoint: string,
): Promise<{ ok: true } | Failure> {
  if (typeof endpoint !== "string" || endpoint.length > 2048) return FAILED;
  const supabase = await signedInClient();
  if (!supabase) return SIGNED_OUT;

  const { error } = await supabase.rpc("delete_push_subscription", {
    endpoint,
  });
  if (error) return FAILED;
  refresh();
  return { ok: true };
}

/** Send a test notification to the person's own devices, at most once a minute. */
export async function sendTestReminder(): Promise<
  { ok: true; message: string } | Failure
> {
  if (!pushConfigured()) {
    return { ok: false, error: "Reminders aren't set up on the server yet." };
  }
  const supabase = await signedInClient();
  if (!supabase) return SIGNED_OUT;

  const { data, error } = await supabase.rpc("claim_push_test");
  if (error?.code === "P0001") {
    return { ok: false, error: "Wait a minute between tests." };
  }
  if (error) return FAILED;
  if (data.length === 0) {
    return { ok: false, error: "Turn reminders on first." };
  }

  let lastFailure: SendFailure | null = null;
  const result = await sendToAll(
    data.map((device) => ({ id: device.endpoint, ...device })),
    TEST_NOTIFICATION,
    // A test is only useful now: drop it if it can't be delivered within a minute.
    (device, notification) =>
      sendWebPush(device, notification, 60, (failure) => {
        lastFailure = failure;
      }),
  );
  for (const endpoint of result.goneIds) {
    await supabase.rpc("delete_push_subscription", { endpoint });
  }
  if (result.goneIds.length > 0) refresh();

  if (result.sent > 0) {
    return {
      ok: true,
      message: "Test sent. It should arrive in a few seconds.",
    };
  }
  return result.goneIds.length > 0
    ? {
        ok: false,
        error: "This device's reminders had expired. Turn them on again.",
      }
    : { ok: false, error: describeSendFailure(lastFailure) };
}

/**
 * "Also tell me when items are added" (ADR 0011), for one of the person's own devices: the one
 * this browser recorded turning reminders on with.
 */
export async function setAddedNotifications(input: {
  subscriptionId: string;
  enabled: boolean;
}): Promise<{ ok: true } | Failure> {
  if (!isUuid(input.subscriptionId) || typeof input.enabled !== "boolean") {
    return FAILED;
  }
  const supabase = await signedInClient();
  if (!supabase) return SIGNED_OUT;

  const { error } = await supabase.rpc("set_push_notify_added", {
    subscription: input.subscriptionId,
    enabled: input.enabled,
  });
  if (error?.code === "P0002") {
    return {
      ok: false,
      error: "This device's reminders were turned off. Reload the page.",
    };
  }
  if (error) return FAILED;
  refresh();
  return { ok: true };
}
