"use server";

import { refresh } from "next/cache";
import { notifyAddedSoon } from "@/features/reminders/added-send";
import { createClient } from "@/lib/supabase/server";
import {
  isUuid,
  parseItemName,
  parseNote,
  parseOneOffText,
  parseQuantity,
} from "./input";
import { findExactItem } from "./suggestions";

// List changes (M1 task 4). Each action checks the session and its input itself; RLS then
// limits every query to the caller's households (ADR 0003). On success the page refreshes.

type Failure = { ok: false; error: string };
export type ActionResult = { ok: true } | Failure;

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

type AddInput = {
  householdId: string;
  /** A suggestion the person picked; otherwise the item is found or created by name. */
  itemId?: string;
  name: string;
  /** Free text that is never tracked (no item, no predictions). */
  oneOff?: boolean;
  /** Set when the person adjusted the entry before adding (Add screen); default 1, no note. */
  quantity?: number;
  note?: string;
};

/** The new entry's id comes back so the Add screen's toast can undo exactly that add. */
export type AddResult = { ok: true; entryId: string } | Failure;

/** Put something on the list: a known item, a new tracked item, or a one-off. */
export async function addToList(input: AddInput): Promise<AddResult> {
  if (!isUuid(input.householdId)) return FAILED;
  const quantity =
    input.quantity === undefined ? 1 : parseQuantity(input.quantity);
  if (!quantity) {
    return { ok: false, error: "Quantity is a whole number from 1 to 999." };
  }
  const note = parseNote(input.note ?? "");
  if (!note.ok) return { ok: false, error: "Notes are up to 200 characters." };
  const supabase = await signedInClient();
  if (!supabase) return SIGNED_OUT;

  const details = {
    household_id: input.householdId,
    quantity,
    note: note.note,
    source: "manual",
  };

  if (input.oneOff) {
    const text = parseOneOffText(input.name);
    if (!text) return { ok: false, error: "Type what you need first." };
    const { data, error } = await supabase
      .from("list_entries")
      .insert({ ...details, text })
      .select("id")
      .single();
    if (error) return FAILED;
    refresh();
    notifyAddedSoon();
    return { ok: true, entryId: data.id };
  }

  const name = parseItemName(input.name);
  if (!name) {
    return { ok: false, error: "Item names are 1 to 100 characters." };
  }

  const item = isUuid(input.itemId)
    ? { id: input.itemId, name }
    : await findOrCreateItem(supabase, input.householdId, name);
  if (!item) return FAILED;

  const { data, error } = await supabase
    .from("list_entries")
    .insert({ ...details, item_id: item.id })
    .select("id")
    .single();
  if (error?.code === "23505") {
    return { ok: false, error: `${item.name} is already on your list.` };
  }
  if (error) return FAILED;

  // Adding a hidden item brings it back to Recent and Frequent (MyFitnessPal does the same).
  await supabase
    .from("items")
    .update({ hidden_at: null })
    .eq("id", item.id)
    .not("hidden_at", "is", null);

  refresh();
  // Tell the other members, about a minute from now (ADR 0011).
  notifyAddedSoon();
  return { ok: true, entryId: data.id };
}

type Client = NonNullable<Awaited<ReturnType<typeof signedInClient>>>;

async function findOrCreateItem(
  supabase: Client,
  householdId: string,
  name: string,
): Promise<{ id: string; name: string } | null> {
  const existing = await supabase
    .from("items")
    .select("id, name")
    .eq("household_id", householdId);
  if (existing.error) return null;
  const match = findExactItem(name, existing.data);
  if (match) return match;

  const created = await supabase
    .from("items")
    .insert({ household_id: householdId, name })
    .select("id, name")
    .single();
  if (!created.error) return created.data;

  // Someone else in the household created it a moment ago: use theirs.
  if (created.error.code === "23505") {
    const again = await supabase
      .from("items")
      .select("id, name")
      .eq("household_id", householdId);
    return again.data ? (findExactItem(name, again.data) ?? null) : null;
  }
  return null;
}

/** Change an entry's quantity and note. */
export async function updateEntry(input: {
  entryId: string;
  quantity: number;
  note: string;
}): Promise<ActionResult> {
  if (!isUuid(input.entryId)) return FAILED;
  const quantity = parseQuantity(input.quantity);
  if (!quantity) {
    return { ok: false, error: "Quantity is a whole number from 1 to 999." };
  }
  const note = parseNote(input.note);
  if (!note.ok) {
    return { ok: false, error: "Notes are up to 200 characters." };
  }
  const supabase = await signedInClient();
  if (!supabase) return SIGNED_OUT;

  const { error } = await supabase
    .from("list_entries")
    .update({ quantity, note: note.note })
    .eq("id", input.entryId);
  if (error) return FAILED;
  refresh();
  return { ok: true };
}

/** Take an entry off the list without buying it (no purchase is recorded). */
export async function removeEntry(input: {
  entryId: string;
}): Promise<ActionResult> {
  if (!isUuid(input.entryId)) return FAILED;
  const supabase = await signedInClient();
  if (!supabase) return SIGNED_OUT;

  const { error } = await supabase
    .from("list_entries")
    .delete()
    .eq("id", input.entryId);
  if (error) return FAILED;
  refresh();
  return { ok: true };
}

/** Mark bought: the database records the purchase in the same step (ADR 0002). */
export async function checkOff(input: {
  entryId: string;
}): Promise<ActionResult> {
  if (!isUuid(input.entryId)) return FAILED;
  const supabase = await signedInClient();
  if (!supabase) return SIGNED_OUT;

  const { error } = await supabase.rpc("check_off_list_entry", {
    entry_id: input.entryId,
  });
  if (error) return FAILED;
  refresh();
  return { ok: true };
}

/** Undo a check-off from the last 24 hours. */
export async function undoCheckOff(input: {
  entryId: string;
  name: string;
}): Promise<ActionResult> {
  if (!isUuid(input.entryId)) return FAILED;
  const supabase = await signedInClient();
  if (!supabase) return SIGNED_OUT;

  const { error } = await supabase.rpc("uncheck_list_entry", {
    entry_id: input.entryId,
  });
  if (error?.code === "23505") {
    return { ok: false, error: `${input.name} is already back on your list.` };
  }
  if (error?.code === "P0001") {
    return {
      ok: false,
      error: "Check-offs can only be undone within 24 hours.",
    };
  }
  if (error) return FAILED;
  refresh();
  return { ok: true };
}

/** Hide an item from Recent and Frequent (it still shows in search), or bring it back. */
export async function setItemHidden(input: {
  itemId: string;
  hidden: boolean;
}): Promise<ActionResult> {
  if (!isUuid(input.itemId)) return FAILED;
  const supabase = await signedInClient();
  if (!supabase) return SIGNED_OUT;

  const { error } = await supabase
    .from("items")
    .update({ hidden_at: input.hidden ? new Date().toISOString() : null })
    .eq("id", input.itemId);
  if (error) return FAILED;
  refresh();
  return { ok: true };
}
