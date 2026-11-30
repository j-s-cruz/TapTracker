import "server-only";
import { createClient } from "@/lib/supabase/server";
import type { HouseholdSettings } from "./settings";

/**
 * The settings of the signed-in user's first household (as on the list page), or null if they
 * have none. RLS returns only households they belong to. Not cached (ADR 0003). Separate from
 * getMyHouseholds, so pages that don't need the settings don't depend on their columns.
 */
export async function getHouseholdSettings(): Promise<HouseholdSettings | null> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("households")
    .select("household_size, time_zone")
    .order("created_at", { ascending: true })
    .limit(1)
    .maybeSingle();

  if (error) {
    throw new Error(`Couldn't load household settings: ${error.message}`);
  }
  return data
    ? { householdSize: data.household_size, timeZone: data.time_zone }
    : null;
}
