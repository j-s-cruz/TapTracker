import "server-only";
import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { connection } from "next/server";
import type { Database } from "./database.types";
import { supabaseEnv } from "./env";

/**
 * Supabase client for Server Components and Server Actions, acting as the signed-in user
 * (their session cookie), so row-level security applies to every query.
 * Create one per request; never share it.
 */
export async function createClient() {
  // Supabase checks token expiry against the current time, which Cache Components only
  // allows at request time. Every query here is per user and per request anyway (ADR 0003).
  await connection();
  const cookieStore = await cookies();
  const { url, publishableKey } = supabaseEnv();

  return createServerClient<Database>(url, publishableKey, {
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet) {
        try {
          for (const { name, value, options } of cookiesToSet) {
            cookieStore.set(name, value, options);
          }
        } catch {
          // Server Components can't set cookies. That's fine: the proxy refreshes the
          // session on every request, and Server Actions (which can) handle sign-in/out.
        }
      },
    },
  });
}
