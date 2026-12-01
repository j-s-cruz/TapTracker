"use server";

import { refresh } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { getMyHouseholds } from "./queries";
import {
  isSupportedTimeZone,
  parseHouseholdSize,
  parseTimeZone,
  type HouseholdSettings,
} from "./settings";

// Household settings (ADR 0007). Members can't update `households` directly: only
// update_household_settings can, and it checks membership and both values itself.

export type SaveResult = { ok: true } | { ok: false; error: string };

async function signedInClient() {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  return data?.claims?.sub ? supabase : null;
}

/** Save both settings of the user's first household. Null clears a setting. */
export async function saveHouseholdSettings(
  input: HouseholdSettings,
): Promise<SaveResult> {
  const size = parseHouseholdSize(input.householdSize);
  if (!size.ok) {
    return { ok: false, error: "Choose from 1 to 20 people, or “Not set”." };
  }
  const timeZone = parseTimeZone(input.timeZone);
  if (!timeZone.ok) {
    return { ok: false, error: "Choose a time zone from the list." };
  }
  const supabase = await signedInClient();
  if (!supabase) {
    return {
      ok: false,
      error: "You've been signed out. Reload the page to sign in again.",
    };
  }
  const [household] = await getMyHouseholds();
  if (!household) {
    return {
      ok: false,
      error: "We couldn't find your household. Reload the page.",
    };
  }

  // Both settings, every time: the function clears any that's left out. That's also how to
  // send null, which its generated types don't allow.
  const { error } = await supabase.rpc("update_household_settings", {
    household: household.id,
    people: size.value ?? undefined,
    zone: timeZone.value ?? undefined,
  });
  if (error?.code === "22023") {
    return {
      ok: false,
      error: "That number of people or time zone isn't allowed.",
    };
  }
  if (error?.code === "P0002") {
    return {
      ok: false,
      error: "We couldn't find your household. Reload the page.",
    };
  }
  if (error) return { ok: false, error: "Something went wrong. Try again." };
  refresh();
  return { ok: true };
}

/**
 * Whether the server supports a time zone. Only for a device whose time zone isn't in the
 * list, because it uses the zone's other name. Saves nothing.
 */
export async function checkTimeZone(name: string): Promise<boolean> {
  if (typeof name !== "string" || !(await signedInClient())) return false;
  return isSupportedTimeZone(name);
}
