import "server-only";
import { createClient } from "@/lib/supabase/server";

export type AccessKey = {
  id: string;
  name: string;
  prefix: string;
  createdAt: string;
  lastUsedAt: string | null;
};

export type ShortcutsPageData = { keys: AccessKey[]; readAt: number };

/** The signed-in user's keys that still work, newest first. RLS returns only their own. */
export async function getShortcutsPageData(): Promise<ShortcutsPageData> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("access_keys")
    .select("id, name, key_prefix, created_at, last_used_at")
    .is("revoked_at", null)
    .order("created_at", { ascending: false });
  if (error) throw new Error(`Couldn't load access keys: ${error.message}`);

  return {
    readAt: Date.now(),
    keys: data.map((k) => ({
      id: k.id,
      name: k.name,
      prefix: k.key_prefix,
      createdAt: k.created_at,
      lastUsedAt: k.last_used_at,
    })),
  };
}
