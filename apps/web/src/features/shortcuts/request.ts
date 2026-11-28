// Parsing for POST /api/list (ADR 0005): the access key from `Authorization: Bearer <key>` and
// what to add from the JSON body `{ "input": "eggs" }`. The database checks the key itself;
// this only rejects requests that can't be right. Limits match items.name (1–100 characters).
// M2b adds `{ "tagId": … }` as a second kind of request here.

export type ListRequest =
  | { ok: true; key: string; input: string }
  | { ok: false; status: 400 | 401; message: string };

const BEARER = /^Bearer\s+(\S+)\s*$/i;

export const MISSING_KEY =
  "Missing or malformed access key. Create one on TapTracker's Connect Shortcuts page.";

export function parseListRequest(
  authorization: string | null,
  body: unknown,
): ListRequest {
  const key = authorization?.match(BEARER)?.[1];
  if (!key) return { ok: false, status: 401, message: MISSING_KEY };

  const raw =
    typeof body === "object" && body !== null && "input" in body
      ? body.input
      : undefined;
  if (typeof raw !== "string") {
    return {
      ok: false,
      status: 400,
      message: 'Send JSON like { "input": "eggs" }.',
    };
  }

  // Dictation often ends with a full stop ("Eggs."); an item name never needs one.
  const input = raw.trim().replace(/\s+/g, " ").replace(/\.+$/, "").trim();
  if (input.length < 1 || input.length > 100) {
    return {
      ok: false,
      status: 400,
      message: "Say an item of 1 to 100 characters.",
    };
  }
  return { ok: true, key, input };
}
