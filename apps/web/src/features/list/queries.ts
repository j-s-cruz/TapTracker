import "server-only";
import { createClient } from "@/lib/supabase/server";
import { getMyHouseholds, type HouseholdSummary } from "@/features/households";
import type { ItemRef } from "./suggestions";

/** How long a check-off stays in "Checked off recently", and can be undone (migration). */
export const RECENT_HOURS = 24;

export type ListEntry = {
  id: string;
  itemId: string | null;
  name: string;
  oneOff: boolean;
  quantity: number;
  note: string | null;
  checkedOffAt: string | null;
};

export type ListPageData = {
  household: HouseholdSummary;
  open: ListEntry[];
  recent: ListEntry[];
  items: ItemRef[];
};

/**
 * Everything the list page shows, read as the signed-in user (RLS). Uses their first
 * household; choosing between several arrives with household invites. Not cached (ADR 0003).
 */
export async function getListPageData(): Promise<ListPageData | null> {
  const [household] = await getMyHouseholds();
  if (!household) return null;

  const supabase = await createClient();
  const since = new Date(
    Date.now() - RECENT_HOURS * 60 * 60 * 1000,
  ).toISOString();
  const columns =
    "id, item_id, text, quantity, note, checked_off_at, items(name)";

  const [open, recent, items] = await Promise.all([
    supabase
      .from("list_entries")
      .select(columns)
      .eq("household_id", household.id)
      .is("checked_off_at", null)
      .order("created_at", { ascending: false }),
    supabase
      .from("list_entries")
      .select(columns)
      .eq("household_id", household.id)
      .gte("checked_off_at", since)
      .order("checked_off_at", { ascending: false }),
    supabase
      .from("items")
      .select("id, name")
      .eq("household_id", household.id)
      .order("name"),
  ]);

  if (open.error || recent.error || items.error) {
    const failed = open.error ?? recent.error ?? items.error;
    throw new Error(`Couldn't load the list: ${failed?.message}`);
  }

  return {
    household,
    open: open.data.map(toEntry),
    recent: recent.data.map(toEntry),
    items: items.data,
  };
}

type EntryRow = {
  id: string;
  item_id: string | null;
  text: string | null;
  quantity: number;
  note: string | null;
  checked_off_at: string | null;
  items: { name: string } | null;
};

function toEntry(row: EntryRow): ListEntry {
  return {
    id: row.id,
    itemId: row.item_id,
    name: row.items?.name ?? row.text ?? "",
    oneOff: row.item_id === null,
    quantity: row.quantity,
    note: row.note,
    checkedOffAt: row.checked_off_at,
  };
}
