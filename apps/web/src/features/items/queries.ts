import "server-only";
import { createClient } from "@/lib/supabase/server";
import { loadPredictionHousehold, loadPurchaseHistory } from "./load-history";
import { buildItemPredictions, type ItemPredictions } from "./predictions";

/**
 * Predictions for every item in the signed-in user's first household (as on the list page), or
 * null if they have none. Read as that user (RLS) and calculated for each request; nothing is
 * saved or cached (ADR 0003, ADR 0007).
 */
export async function getItemPredictions(): Promise<ItemPredictions | null> {
  const supabase = await createClient();
  const household = await loadPredictionHousehold(supabase);
  if (!household) return null;

  return buildItemPredictions({
    items: await loadPurchaseHistory(supabase, household.id),
    savedTimeZone: household.savedTimeZone,
    // createClient() has already waited for the request, so reading the clock is safe here.
    now: new Date(),
  });
}
