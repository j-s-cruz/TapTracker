// Parsing for POST /api/list (ADR 0005, ADR 0006): the access key from `Authorization: Bearer
// <key>` and what to add from the JSON body: an item name `{ "input": "eggs" }` or a sticker
// `{ "tagId": "Ab3xK9pQ2mZt7Lw0" }`. A sticker URL sent as `input` counts as that sticker, which
// is how the one "Add to TapTracker" shortcut serves both Siri and sticker automations.
// The database checks the key itself; this only rejects requests that can't be right.
// Limits match items.name (1–100 characters).

import { isTagId, parseTagUrl } from "@taptracker/shared";

export type ListRequest =
  | { ok: true; key: string; input: string }
  | { ok: true; key: string; tagId: string }
  | { ok: false; status: 400 | 401; message: string };

const BEARER = /^Bearer\s+(\S+)\s*$/i;

export const MISSING_KEY =
  "Missing or malformed access key. Create one on TapTracker's Connect Shortcuts page.";

const BAD_TAG = "That isn't a TapTracker sticker.";

function field(body: unknown, name: string): unknown {
  return typeof body === "object" && body !== null && name in body
    ? (body as Record<string, unknown>)[name]
    : undefined;
}

export function parseListRequest(
  authorization: string | null,
  body: unknown,
): ListRequest {
  const key = authorization?.match(BEARER)?.[1];
  if (!key) return { ok: false, status: 401, message: MISSING_KEY };

  const rawTag = field(body, "tagId");
  if (rawTag !== undefined) {
    if (typeof rawTag !== "string") {
      return { ok: false, status: 400, message: BAD_TAG };
    }
    const trimmed = rawTag.trim();
    const tagId = isTagId(trimmed) ? trimmed : parseTagUrl(trimmed);
    if (!tagId) return { ok: false, status: 400, message: BAD_TAG };
    return { ok: true, key, tagId };
  }

  const raw = field(body, "input");
  if (typeof raw !== "string") {
    return {
      ok: false,
      status: 400,
      message: 'Send JSON like { "input": "eggs" }.',
    };
  }

  const tagId = parseTagUrl(raw);
  if (tagId) return { ok: true, key, tagId };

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
