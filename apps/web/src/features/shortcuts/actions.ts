"use server";

import { refresh } from "next/cache";
import { isUuid } from "@/features/list/input";
import { createClient } from "@/lib/supabase/server";
import { parseKeyName } from "./keys";

// Access key changes (ADR 0005). Both go through database functions that act only on the
// caller's own keys; the session is checked here first for a clear message.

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

/** Make a key. The full key comes back only here, to be shown once. */
export async function createKey(input: {
  name: string;
}): Promise<{ ok: true; key: string } | Failure> {
  const name = parseKeyName(input.name);
  if (!name) return { ok: false, error: "Key names are 1 to 50 characters." };
  const supabase = await signedInClient();
  if (!supabase) return SIGNED_OUT;

  const { data, error } = await supabase.rpc("create_access_key", {
    key_name: name,
  });
  if (error) return FAILED;
  refresh();
  return { ok: true, key: data };
}

/** Revoke a key for good: Shortcuts using it stop working at once. */
export async function revokeKey(input: {
  keyId: string;
}): Promise<{ ok: true } | Failure> {
  if (!isUuid(input.keyId)) return FAILED;
  const supabase = await signedInClient();
  if (!supabase) return SIGNED_OUT;

  const { error } = await supabase.rpc("revoke_access_key", {
    key_id: input.keyId,
  });
  if (error) return FAILED;
  refresh();
  return { ok: true };
}
