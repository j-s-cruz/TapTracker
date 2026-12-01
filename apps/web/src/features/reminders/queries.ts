import "server-only";
import { createClient } from "@/lib/supabase/server";
import { loadRunningLow, type RunningLowResult } from "./load";

/**
 * Items that may run low soon in the signed-in user's first household (as on the list page).
 * Read as that user (RLS) and calculated for each request; nothing is saved or cached
 * (ADR 0003, ADR 0008).
 */
export async function getRunningLow(): Promise<RunningLowResult> {
  const supabase = await createClient();
  // createClient() has already waited for the request, so reading the clock is safe here.
  return loadRunningLow(supabase, new Date());
}
