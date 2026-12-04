import "server-only";
import { createClient } from "@/lib/supabase/server";
import { resolveTimeZone } from "../items/predictions";
import { describeLastCheck } from "./push";
import { cleanKey } from "./push-errors";

export type ReminderCardData = {
  /** Both push keys are set on the server. */
  configured: boolean;
  /** The public key, for subscribing; null when push isn't set up. */
  publicKey: string | null;
  timeZoneSet: boolean;
  /** The signed-in person's own saved subscriptions (never anyone else's). */
  mySubscriptionIds: string[];
  /** Those of them with "Also tell me when items are added" turned off (ADR 0011). */
  addedOffIds: string[];
  /** The household's latest reminder check in words, or null. */
  lastCheck: string | null;
};

/**
 * What the reminder card needs, read as the signed-in user (RLS): their own subscription ids and
 * their first household's latest check. Not cached (ADR 0003). Null without a household.
 */
export async function getReminderCardData(): Promise<ReminderCardData | null> {
  const supabase = await createClient();
  const { data: household, error } = await supabase
    .from("households")
    .select("id, time_zone")
    .order("created_at", { ascending: true })
    .limit(1)
    .maybeSingle();
  if (error) throw new Error(`Couldn't load your household: ${error.message}`);
  if (!household) return null;

  const [subscriptions, runs] = await Promise.all([
    // RLS returns only the caller's own subscriptions.
    supabase.from("push_subscriptions").select("id, notify_added"),
    supabase
      .from("reminder_runs")
      .select("claimed_at, outcome, sent")
      .eq("household_id", household.id)
      .order("local_day", { ascending: false })
      .limit(1)
      .maybeSingle(),
  ]);
  if (subscriptions.error || runs.error) {
    const failed = subscriptions.error ?? runs.error;
    throw new Error(`Couldn't load reminders: ${failed?.message}`);
  }

  // Cleaned the same way as for sending, so the device subscribes with the key the server signs
  // with.
  const publicKey = cleanKey(process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY);
  const configured =
    publicKey !== null && cleanKey(process.env.VAPID_PRIVATE_KEY) !== null;
  const run = runs.data;
  return {
    configured,
    publicKey: configured ? publicKey : null,
    timeZoneSet: household.time_zone !== null,
    mySubscriptionIds: subscriptions.data.map((s) => s.id),
    addedOffIds: subscriptions.data
      .filter((s) => !s.notify_added)
      .map((s) => s.id),
    lastCheck: describeLastCheck(
      run && {
        claimedAt: run.claimed_at,
        outcome: run.outcome,
        sent: run.sent ?? 0,
      },
      // createClient() has already waited for the request, so reading the clock is safe here.
      new Date(),
      resolveTimeZone(household.time_zone).timeZone,
    ),
  };
}
