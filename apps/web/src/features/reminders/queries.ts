import "server-only";
import { createClient } from "@/lib/supabase/server";
import type { ItemPredictions } from "../items/predictions";
import { loadRunningLowData } from "./load";
import { buildRunningLow } from "./running-low";

/** `householdId` is the items' household, whose list they can be added to. */
export type RunningLow = ItemPredictions & { householdId: string };

/**
 * Items that may run low soon in the signed-in user's first household (as on the list page), or
 * null if they have none. Read as that user (RLS) and calculated for each request; nothing is
 * saved or cached (ADR 0003, ADR 0008).
 */
export async function getRunningLow(): Promise<RunningLow | null> {
  const data = await loadRunningLowData(await createClient());
  if (!data) return null;

  const { householdId, ...input } = data;
  // createClient() has already waited for the request, so reading the clock is safe here.
  return { householdId, ...buildRunningLow({ ...input, now: new Date() }) };
}
