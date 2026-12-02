# ADR 0006: Sticker automations send the sticker's URL through the one shortcut

Status: accepted · 2026-11-28 · partly replaced by [ADR 0009](0009-web-push-reminders.md) (2026-12-02)

> **Replaced by ADR 0009:** the exact list of functions `anon` may execute, which also includes the three reminder job functions. The original text is kept below.

Adds to ADR 0001 (how a tap reaches us in stage 1) and ADR 0005 (the `{ tagId }` request). Nothing in them is reversed.

## Context

ADR 0001 has a personal NFC automation per sticker run the shortcut "with that sticker's `tagId`", and ADR 0005 adds `{ "tagId": … }` to `POST /api/list`. But the one "Add to TapTracker" shortcut receives plain Text (for Siri and the Share Sheet) and sends it as `{ "input": … }`. Either the shortcut learns to tell a tag ID from an item name, which means a second request body and an If block that every phone must build, or the server tells them apart.

## Decision

- **A sticker's automation passes the sticker's own URL**, `https://taptracker.vercel.app/t/<tagId>`, as Text into "Add to TapTracker" (Text action → Run Shortcut). The shortcut is unchanged and sends it as `input`.
- **`POST /api/list` recognises a sticker URL in `input`** with `parseTagUrl` from `packages/shared` (any http(s) host, path exactly `/t/<tagId>`) and handles it as `{ tagId }`. Nobody dictates a URL, so typed and spoken items are never mistaken for stickers. A bare tag ID in `input` stays an item name.
- `{ "tagId": "<id or sticker URL>" }` also works, for curl and later clients. When both fields are sent, `tagId` wins.
- **Tag IDs:** 16 base62 characters from `generateTagId` in `packages/shared` (about 95 bits, without modulo bias); the database accepts 12–32 (ADR 0001 asks for 12+). The server action that creates a sticker makes the ID and inserts the row as the member, under RLS.
- **Two database functions**, both reusing ADR 0005's `private.add_item_to_list` through one private `tap_tag` step that also writes `tag_taps`:
  - `add_tag_from_token(key, tag)` for `anon` (Shortcuts). The key is checked first (`28000`), then the tag ID's format (`22023`); a sticker of another household is "not found" (`P0002`) and writes nothing. The API answers `401`, `400` and `404`.
  - `add_tag(tag)` for signed-in members, used by the `/t/<tagId>` page (ADR 0001 stage 2).
- **`tag_taps` records every tap**, with the item the sticker meant then, who tapped, `via` (`shortcut` or `link`) and `added` (false when the item was already on the list). Deleting a sticker keeps its taps, with `tag_id` emptied.
- **The `/t/<tagId>` page adds the item from the browser** (a Server Action, so a POST) once it's open, never while rendering, so link previews and prefetching can't add anything. Signed out, the proxy sends the visitor to sign in and back.
- `anon` may execute exactly `add_from_token` and `add_tag_from_token` (`010-structure.sql`).

## Consequences

- Setting up a sticker on a phone is: write the URL with an NFC writer app, then one automation with two actions. The Connect Shortcuts page shows the steps and each sticker's URL to copy.
- The same URL serves the automation and background tag reading, so a sticker carries one record and nothing phone-specific.
- If the domain changes, both the stickers and the automations' Text actions need the new URL; `parseTagUrl` accepts any host, so old automations keep working while the old domain still forwards requests.
