import "server-only";
import { createClient } from "@/lib/supabase/server";
import { loadAllRows } from "./load-all";
import { buildItemPredictions, type ItemPredictions } from "./predictions";

/**
 * Predictions for every item in the signed-in user's first household (as on the list page), or
 * null if they have none. Read as that user (RLS) and calculated for each request; nothing is
 * saved or cached (ADR 0003, ADR 0007).
 */
export async function getItemPredictions(): Promise<ItemPredictions | null> {
  const supabase = await createClient();
  const { data: household, error } = await supabase
    .from("households")
    .select("id, time_zone")
    .order("created_at", { ascending: true })
    .limit(1)
    .maybeSingle();
  if (error) throw new Error(`Couldn't load your household: ${error.message}`);
  if (!household) return null;

  const rows = await loadAllRows(
    async (after) => {
      const query = supabase
        .from("item_purchase_history")
        .select("item_id, name, recent_purchases", {
          count: after === null ? "exact" : undefined,
        })
        .eq("household_id", household.id)
        .order("item_id", { ascending: true });
      const page = await (after === null ? query : query.gt("item_id", after));
      if (page.error) {
        throw new Error(`Couldn't load your items: ${page.error.message}`);
      }
      return { rows: page.data, total: page.count };
    },
    (row) => row.item_id,
  );

  return buildItemPredictions({
    items: rows.map((row) => ({
      itemId: row.item_id,
      name: row.name,
      purchases: row.recent_purchases ?? [],
    })),
    savedTimeZone: household.time_zone,
    // createClient() has already waited for the request, so reading the clock is safe here.
    now: new Date(),
  });
}
