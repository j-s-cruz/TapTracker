import "server-only";
import { createClient } from "@supabase/supabase-js";
import type { Database } from "./database.types";
import { supabaseEnv } from "./env";

/**
 * Supabase client with the publishable key and no session (role `anon`), for the token API and
 * the reminder job. anon can call only the access key functions (ADR 0005, ADR 0006) and the
 * reminder job's functions (ADR 0009); the access key or job key is the credential.
 */
export function createAnonClient() {
  const { url, publishableKey } = supabaseEnv();
  return createClient<Database>(url, publishableKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}
