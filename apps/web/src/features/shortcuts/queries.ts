import "server-only";
import { createClient } from "@/lib/supabase/server";
import { getMyHouseholds } from "@/features/households";

export type AccessKey = {
  id: string;
  name: string;
  prefix: string;
  createdAt: string;
  lastUsedAt: string | null;
};

/** A sticker (ADR 0001): its tag ID and the item a tap adds. */
export type Sticker = {
  tagId: string;
  itemId: string;
  itemName: string;
  lastTapAt: string | null;
};

export type ItemChoice = { id: string; name: string };

export type ShortcutsPageData = {
  keys: AccessKey[];
  stickers: Sticker[];
  /** The household's items, by name, for linking a sticker. */
  items: ItemChoice[];
  readAt: number;
};

/**
 * The signed-in user's keys that still work (newest first) and their first household's
 * stickers and items. RLS returns only their own keys and their own household's rows.
 */
export async function getShortcutsPageData(): Promise<ShortcutsPageData> {
  const supabase = await createClient();
  const [household] = await getMyHouseholds();

  const keysQuery = supabase
    .from("access_keys")
    .select("id, name, key_prefix, created_at, last_used_at")
    .is("revoked_at", null)
    .order("created_at", { ascending: false });

  if (!household) {
    const keys = await keysQuery;
    if (keys.error) {
      throw new Error(`Couldn't load access keys: ${keys.error.message}`);
    }
    return {
      readAt: Date.now(),
      keys: toKeys(keys.data),
      stickers: [],
      items: [],
    };
  }

  const [keys, tags, items, taps] = await Promise.all([
    keysQuery,
    supabase
      .from("tags")
      .select("tag_id, item_id, created_at, items(name)")
      .eq("household_id", household.id)
      .order("created_at", { ascending: true }),
    supabase
      .from("items")
      .select("id, name")
      .eq("household_id", household.id)
      .order("name", { ascending: true }),
    // The latest tap per sticker. A household has a handful of stickers, so recent taps are few.
    supabase
      .from("tag_taps")
      .select("tag_id, tapped_at")
      .eq("household_id", household.id)
      .not("tag_id", "is", null)
      .order("tapped_at", { ascending: false })
      .limit(500),
  ]);
  if (keys.error || tags.error || items.error || taps.error) {
    const failed = keys.error ?? tags.error ?? items.error ?? taps.error;
    throw new Error(`Couldn't load Connect Shortcuts: ${failed?.message}`);
  }

  const lastTap = new Map<string, string>();
  for (const tap of taps.data) {
    if (tap.tag_id && !lastTap.has(tap.tag_id))
      lastTap.set(tap.tag_id, tap.tapped_at);
  }

  return {
    readAt: Date.now(),
    keys: toKeys(keys.data),
    stickers: tags.data.map((t) => ({
      tagId: t.tag_id,
      itemId: t.item_id,
      itemName: t.items?.name ?? "",
      lastTapAt: lastTap.get(t.tag_id) ?? null,
    })),
    items: items.data
      .map((i) => ({ id: i.id, name: i.name }))
      .sort((a, b) =>
        a.name.localeCompare(b.name, undefined, { sensitivity: "base" }),
      ),
  };
}

function toKeys(
  rows: {
    id: string;
    name: string;
    key_prefix: string;
    created_at: string;
    last_used_at: string | null;
  }[],
): AccessKey[] {
  return rows.map((k) => ({
    id: k.id,
    name: k.name,
    prefix: k.key_prefix,
    createdAt: k.created_at,
    lastUsedAt: k.last_used_at,
  }));
}
