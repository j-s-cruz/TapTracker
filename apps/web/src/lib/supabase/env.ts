// Supabase connection settings, read once with a clear error when they're missing.
// Both values are safe in the browser: row-level security protects the data (ADR 0003).
// Names are listed in .env.example; local values come from `npx supabase status`.

export function supabaseEnv(): { url: string; publishableKey: string } {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const publishableKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !publishableKey) {
    throw new Error(
      "Missing NEXT_PUBLIC_SUPABASE_URL or NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY. " +
        "Create apps/web/.env.local (see README.md, Setup).",
    );
  }
  return { url, publishableKey };
}
