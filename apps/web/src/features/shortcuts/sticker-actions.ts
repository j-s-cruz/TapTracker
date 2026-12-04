"use server";

import { refresh } from "next/cache";
import { generateTagId, isTagId } from "@taptracker/shared";
import { getMyHouseholds } from "@/features/households";
import { isUuid } from "@/features/list/input";
import { notifyAddedSoon } from "@/features/reminders/added-send";
import { createClient } from "@/lib/supabase/server";

// Sticker changes (ADR 0001, ADR 0006). Members write `tags` directly; RLS keeps every change
// inside their own household and the database refuses an item from another household.
// Taps from the /t/<tagId> page go through `add_tag`, which records the tap.

type Failure = { ok: false; error: string };

const SIGNED_OUT: Failure = {
  ok: false,
  error: "You've been signed out. Reload the page to sign in again.",
};
const FAILED: Failure = {
  ok: false,
  error: "Something went wrong. Try again.",
};

async function signedInClient() {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  return data?.claims?.sub ? supabase : null;
}

/** Make a new sticker for an item. Returns its tag ID, to be written on the sticker. */
export async function createSticker(input: {
  itemId: string;
}): Promise<{ ok: true; tagId: string } | Failure> {
  if (!isUuid(input.itemId)) return { ok: false, error: "Pick an item first." };
  const supabase = await signedInClient();
  if (!supabase) return SIGNED_OUT;
  const [household] = await getMyHouseholds();
  if (!household) return FAILED;

  const tagId = generateTagId((bytes) => crypto.getRandomValues(bytes));
  const { error } = await supabase.from("tags").insert({
    household_id: household.id,
    tag_id: tagId,
    item_id: input.itemId,
  });
  if (error) return FAILED;
  refresh();
  return { ok: true, tagId };
}

/** Point a sticker at another item. The sticker itself is never rewritten. */
export async function moveSticker(input: {
  tagId: string;
  itemId: string;
}): Promise<{ ok: true } | Failure> {
  if (!isTagId(input.tagId) || !isUuid(input.itemId)) return FAILED;
  const supabase = await signedInClient();
  if (!supabase) return SIGNED_OUT;

  const { data, error } = await supabase
    .from("tags")
    .update({ item_id: input.itemId })
    .eq("tag_id", input.tagId)
    .select("tag_id");
  if (error || data.length === 0) return FAILED;
  refresh();
  return { ok: true };
}

/** Forget a sticker. Its taps stay as history; tapping it afterwards adds nothing. */
export async function deleteSticker(input: {
  tagId: string;
}): Promise<{ ok: true } | Failure> {
  if (!isTagId(input.tagId)) return FAILED;
  const supabase = await signedInClient();
  if (!supabase) return SIGNED_OUT;

  const { error } = await supabase
    .from("tags")
    .delete()
    .eq("tag_id", input.tagId);
  if (error) return FAILED;
  refresh();
  return { ok: true };
}

/** A tap from the /t/<tagId> page: add the sticker's item for the signed-in member. */
export async function tapSticker(input: {
  tagId: string;
}): Promise<{ ok: true; message: string } | Failure> {
  if (!isTagId(input.tagId)) {
    return { ok: false, error: "That isn't a TapTracker sticker." };
  }
  const supabase = await signedInClient();
  if (!supabase) return SIGNED_OUT;

  const { data, error } = await supabase.rpc("add_tag", { tag: input.tagId });
  if (error?.code === "P0002") {
    return {
      ok: false,
      error:
        "This sticker isn't linked to an item in your household. Link it on the Connect Shortcuts page.",
    };
  }
  if (error) return FAILED;
  // Tell the other members, about a minute from now (ADR 0011).
  notifyAddedSoon();
  return { ok: true, message: data };
}
