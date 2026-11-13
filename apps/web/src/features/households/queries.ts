import "server-only";
import { createClient } from "@/lib/supabase/server";

export type HouseholdSummary = { id: string; name: string };

/**
 * The signed-in user's households, oldest first. RLS returns only households they belong to
 * (ADR 0003). Not cached: household data is read per request as the user, never shared.
 */
export async function getMyHouseholds(): Promise<HouseholdSummary[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("households")
    .select("id, name")
    .order("created_at", { ascending: true });

  if (error) {
    throw new Error(`Couldn't load households: ${error.message}`);
  }
  return data;
}
