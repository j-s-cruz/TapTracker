// Loading what reminders need (ADR 0008). The caller passes the signed-in user's client, so RLS
// applies. Every query is also limited to one household, because a user can belong to several.
// A failed read throws, so it can't look like nothing is running low.

import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";
import { loadAllRows } from "../items/load-all";
import {
  loadPredictionHousehold,
  loadPurchaseHistory,
} from "../items/load-history";
import type { ItemPredictions } from "../items/predictions";
import {
  buildRunningLow,
  type OpenEntry,
  type RunningLowInput,
} from "./running-low";

type Client = SupabaseClient<Database>;

/** `householdId` is the items' household, whose list they can be added to. */
export type RunningLow = ItemPredictions & { householdId: string };

/** "failed" is kept apart from "ready", so it can't look like nothing is running low. */
export type RunningLowResult =
  | { kind: "ready"; data: RunningLow }
  | { kind: "no-household" }
  | { kind: "failed" };

/** Items that may run low soon. Never throws: a failed read is logged and gives "failed". */
export async function loadRunningLow(
  supabase: Client,
  now: Date,
): Promise<RunningLowResult> {
  try {
    const data = await loadRunningLowData(supabase);
    if (!data) return { kind: "no-household" };
    const { householdId, ...input } = data;
    return {
      kind: "ready",
      data: { householdId, ...buildRunningLow({ ...input, now }) },
    };
  } catch (error) {
    console.error("Couldn't load Running low:", error);
    return { kind: "failed" };
  }
}

export type RunningLowData = Omit<RunningLowInput, "now"> & {
  householdId: string;
};

/** Data for the user's first household (as on the list page), or null if they have none. */
export async function loadRunningLowData(
  supabase: Client,
): Promise<RunningLowData | null> {
  const household = await loadPredictionHousehold(supabase);
  if (!household) return null;

  const [items, hiddenItemIds, openEntries] = await Promise.all([
    loadPurchaseHistory(supabase, household.id),
    loadHiddenItemIds(supabase, household.id),
    loadOpenEntries(supabase, household.id),
  ]);
  return {
    householdId: household.id,
    savedTimeZone: household.savedTimeZone,
    items,
    hiddenItemIds,
    openEntries,
  };
}

async function loadHiddenItemIds(
  supabase: Client,
  householdId: string,
): Promise<string[]> {
  const rows = await loadAllRows(
    async (after) => {
      const query = supabase
        .from("items")
        .select("id", { count: after === null ? "exact" : undefined })
        .eq("household_id", householdId)
        .not("hidden_at", "is", null)
        .order("id", { ascending: true });
      const page = await (after === null ? query : query.gt("id", after));
      if (page.error) {
        throw new Error(
          `Couldn't load your hidden items: ${page.error.message}`,
        );
      }
      return { rows: page.data, total: page.count };
    },
    (row) => row.id,
  );
  return rows.map((row) => row.id);
}

async function loadOpenEntries(
  supabase: Client,
  householdId: string,
): Promise<OpenEntry[]> {
  const rows = await loadAllRows(
    async (after) => {
      const query = supabase
        .from("list_entries")
        .select("id, item_id, text", {
          count: after === null ? "exact" : undefined,
        })
        .eq("household_id", householdId)
        .is("checked_off_at", null)
        .order("id", { ascending: true });
      const page = await (after === null ? query : query.gt("id", after));
      if (page.error) {
        throw new Error(`Couldn't load your list: ${page.error.message}`);
      }
      return { rows: page.data, total: page.count };
    },
    (row) => row.id,
  );
  return rows.map((row) => ({ itemId: row.item_id, text: row.text }));
}
