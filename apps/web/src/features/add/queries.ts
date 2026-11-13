import "server-only";
import { createClient } from "@/lib/supabase/server";
import { getMyHouseholds, type HouseholdSummary } from "@/features/households";
import type { ItemRef } from "@/features/list/suggestions";
import type { ItemHistory } from "./history";

export type AddScreenData = {
  household: HouseholdSummary;
  items: ItemRef[];
  history: ItemHistory[];
  openItemIds: string[];
  /** When this was read (ms since epoch), for "bought 3 days ago": the clock is read here,
   * at request time, not during render. */
  readAt: number;
};

/** What the Add screen needs, read as the signed-in user (RLS). Not cached (ADR 0003). */
export async function getAddScreenData(): Promise<AddScreenData | null> {
  const [household] = await getMyHouseholds();
  if (!household) return null;

  const supabase = await createClient();
  const [history, open] = await Promise.all([
    supabase
      .from("item_history")
      .select(
        "item_id, name, hidden_at, last_added_at, last_bought_at, times_bought_90d",
      )
      .eq("household_id", household.id)
      .order("name"),
    supabase
      .from("list_entries")
      .select("item_id")
      .eq("household_id", household.id)
      .is("checked_off_at", null)
      .not("item_id", "is", null),
  ]);

  if (history.error || open.error) {
    const failed = history.error ?? open.error;
    throw new Error(`Couldn't load the Add screen: ${failed?.message}`);
  }

  // The view's columns are nullable in the generated types (views carry no NOT NULL);
  // item_id and name always come from items, where they are required.
  const rows: ItemHistory[] = history.data.flatMap((row) =>
    row.item_id && row.name
      ? [
          {
            itemId: row.item_id,
            name: row.name,
            hiddenAt: row.hidden_at,
            lastAddedAt: row.last_added_at,
            lastBoughtAt: row.last_bought_at,
            timesBought90d: row.times_bought_90d ?? 0,
          },
        ]
      : [],
  );

  return {
    household,
    items: rows.map((r) => ({ id: r.itemId, name: r.name })),
    history: rows,
    openItemIds: open.data.flatMap((e) => (e.item_id ? [e.item_id] : [])),
    readAt: Date.now(),
  };
}
