// Input checks for list changes. Server Actions run every value through these before
// touching the database; the limits match the table constraints (supabase/migrations).

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function cleanText(input: string): string {
  return input.trim().replace(/\s+/g, " ");
}

/** A tracked item's name: 1–100 characters (items.name). */
export function parseItemName(input: string): string | null {
  const name = cleanText(input);
  return name.length >= 1 && name.length <= 100 ? name : null;
}

/** A one-off's text: 1–200 characters (list_entries.text). */
export function parseOneOffText(input: string): string | null {
  const text = cleanText(input);
  return text.length >= 1 && text.length <= 200 ? text : null;
}

/** A whole number 1–999 (list_entries.quantity). */
export function parseQuantity(input: unknown): number | null {
  return typeof input === "number" &&
    Number.isInteger(input) &&
    input >= 1 &&
    input <= 999
    ? input
    : null;
}

/** An optional note up to 200 characters; blank means no note. */
export function parseNote(
  input: string,
): { ok: true; note: string | null } | { ok: false } {
  const note = input.trim();
  if (note.length > 200) return { ok: false };
  return { ok: true, note: note || null };
}

export function isUuid(input: unknown): input is string {
  return typeof input === "string" && UUID_PATTERN.test(input);
}
