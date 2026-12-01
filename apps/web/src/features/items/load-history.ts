// Loading what predictions need, for the Items page and reminders (ADR 0007, ADR 0008). The
// caller passes the signed-in user's client, so RLS applies. Nothing is saved or cached.

import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";
import { loadAllRows } from "./load-all";
import type { ItemPurchases } from "./predictions";

type Client = SupabaseClient<Database>;

/** The user's first household (as on the list page), or null if they have none. */
export async function loadPredictionHousehold(
  supabase: Client,
): Promise<{ id: string; savedTimeZone: string | null } | null> {
  const { data, error } = await supabase
    .from("households")
    .select("id, time_zone")
    .order("created_at", { ascending: true })
    .limit(1)
    .maybeSingle();
  if (error) throw new Error(`Couldn't load your household: ${error.message}`);
  return data && { id: data.id, savedTimeZone: data.time_zone };
}

/** Every item in the household, with its newest check-offs. */
export async function loadPurchaseHistory(
  supabase: Client,
  householdId: string,
): Promise<ItemPurchases[]> {
  const rows = await loadAllRows(
    async (after) => {
      const query = supabase
        .from("item_purchase_history")
        .select("item_id, name, recent_purchases", {
          count: after === null ? "exact" : undefined,
        })
        .eq("household_id", householdId)
        .order("item_id", { ascending: true });
      const page = await (after === null ? query : query.gt("item_id", after));
      if (page.error) {
        throw new Error(`Couldn't load your items: ${page.error.message}`);
      }
      return { rows: page.data, total: page.count };
    },
    (row) => row.item_id,
  );

  return rows.map((row) => ({
    itemId: row.item_id,
    name: row.name,
    purchases: row.recent_purchases ?? [],
  }));
}
