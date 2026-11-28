// Small helpers for the Connect Shortcuts page (ADR 0005). Limits match access_keys.name.

const DAY_MS = 24 * 60 * 60 * 1000;

/** A key's name, e.g. "My iPhone": 1–50 characters. */
export function parseKeyName(input: string): string | null {
  const name = input.trim().replace(/\s+/g, " ");
  return name.length >= 1 && name.length <= 50 ? name : null;
}

/** When a key was created or last used, in words: "never", "today", "3 days ago". */
export function describeKeyUse(iso: string | null, now: number): string {
  if (!iso) return "never";
  const days = Math.floor((now - Date.parse(iso)) / DAY_MS);
  if (days <= 0) return "today";
  if (days === 1) return "yesterday";
  return `${days} days ago`;
}
