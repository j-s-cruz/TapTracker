import { sendAddedNotifications } from "@/features/reminders/added-send";
import { isAuthorized, runReminders } from "@/features/reminders/job";
import { cleanKey } from "@/features/reminders/push-errors";
import { pushConfigured, sendWebPush } from "@/features/reminders/push-send";
import { createAnonClient } from "@/lib/supabase/anon";

// The morning reminder job (ADR 0009). Vercel Schedules calls this every hour (vercel.json) with
// `Authorization: Bearer <CRON_SECRET>`. It reaches the database only through the three job
// functions, with the job key; Supabase's secret key isn't used. Replies with counts only.
// It also sends any "added to your list" notifications an add didn't (ADR 0011).

/** A morning reminder is useless by evening: drop it if it can't be delivered within 3 hours. */
const REMINDER_TTL_SECONDS = 3 * 60 * 60;

export async function POST(request: Request) {
  if (
    !isAuthorized(request.headers.get("authorization"), process.env.CRON_SECRET)
  ) {
    return Response.json({ message: "Unauthorized" }, { status: 401 });
  }
  const key = cleanKey(process.env.REMINDER_JOB_KEY);
  if (!key || !pushConfigured()) {
    console.error(
      "Reminders aren't set up: the job key or push keys are missing.",
    );
    return Response.json(
      { message: "Reminders aren't set up" },
      { status: 503 },
    );
  }

  // The catch-up for "added" notifications: separate, so neither job can stop the other.
  const added = await sendAddedNotifications().catch((error: unknown) => {
    console.error(
      "Added notifications failed:",
      error instanceof Error ? error.message : error,
    );
    return null;
  });
  if (added && added.devices > 0) console.log("Added notifications:", added);

  const supabase = createAnonClient();
  try {
    const summary = await runReminders(new Date(), {
      listHouseholds: async () => {
        const { data, error } = await supabase.rpc("reminder_households", {
          key,
        });
        if (error)
          throw new Error(
            `reminder_households: ${error.code} ${error.message}`,
          );
        return data;
      },
      claim: async (household, day) => {
        const { data, error } = await supabase.rpc("claim_reminder", {
          key,
          household,
          day,
        });
        if (error) throw new Error(`claim_reminder: ${error.code}`);
        return data;
      },
      finish: async (run, outcome, sent, failed, gone) => {
        const { error } = await supabase.rpc("finish_reminder", {
          key,
          run,
          outcome,
          sent,
          failed,
          gone,
        });
        if (error) throw new Error(`finish_reminder: ${error.code}`);
      },
      send: (device, notification) =>
        sendWebPush(device, notification, REMINDER_TTL_SECONDS),
    });
    console.log("Reminders:", summary);
    // An error status makes failures show in Vercel's run history.
    return Response.json(summary, { status: summary.failed > 0 ? 500 : 200 });
  } catch (error) {
    console.error(
      "Reminders failed:",
      error instanceof Error ? error.message : error,
    );
    return Response.json({ message: "Reminders failed" }, { status: 500 });
  }
}
