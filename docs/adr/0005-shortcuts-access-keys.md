# ADR 0005: Shortcuts sign in with an access key, checked by a database function

Status: accepted · 2026-11-27 · partly replaced by [ADR 0009](0009-web-push-reminders.md) (2026-12-02)

> **Replaced by ADR 0009:** the exact list of functions `anon` may execute, which also includes the three reminder job functions. Access keys still can't use them.

> **Corrected by [ADR 0008](0008-in-app-reminders.md) (2026-12-01):** a leaked key can reveal a little. Adding an item can reply "already on your list", so someone with the key can find out whether a particular item is there. The decisions are unchanged, and the original text is kept below.

Replaces three details of earlier ADRs: the "service key for the token API" line in ADR 0003, the name "personal access tokens" in ADR 0003 and ADR 0004, and the shortcut's name "TapTracker Add" in ADR 0001 and ADR 0004.

## Context

iOS Shortcuts (ADR 0004) can't use the web sign-in: it has no session cookie and can't type an email code. It needs a long-lived secret it can send with every request. ADR 0003 planned for the token API to look up the token's user with Supabase's secret key, which bypasses row-level security. That key would be the most powerful secret in the project, held by a web route that anyone on the internet can call.

## Decision

- **Name:** the people using the app see "access keys" ("Connect Shortcuts → Create a key"), which reads more plainly than "personal access token". The code, table and functions use the same name: `access_keys`, `create_access_key`, `revoke_access_key`. Older docs that say "personal access tokens" mean these.
- **What a key is:** `tt_` followed by 32 random bytes in base64url (43 characters), made by `extensions.gen_random_bytes`. The `tt_` start makes a leaked key easy to recognise in logs and secret scanners.
- **Storage:** only the SHA-256 hash of the key (`key_hash`, unique) and a short display prefix (`key_prefix`, the first 8 characters after `tt_`) are stored. The full key is returned once, by `create_access_key`, and shown once on the Connect Shortcuts page. A lost key is revoked and replaced, never recovered.
- **Each key belongs to one user and one household** (the user's first household, as on the list page). It keeps `created_at`, `last_used_at` and `revoked_at`; revoking is permanent.
- **Checked by the database, not by server code with the secret key.** `public.add_from_token(key, input)` is a `security definer` function that the token API calls with the publishable key and no session (role `anon`). It:
  1. hashes the key and finds an unrevoked key whose owner is still a member of the key's household, else fails with SQLSTATE `28000` and writes nothing;
  2. updates `last_used_at`;
  3. finds the household's item by name (case-insensitive, trimmed, as `items_household_id_name_key`), or creates a tracked item with that name;
  4. adds it to the list with `source = 'shortcut'`, `created_by` = the key's owner, or replies "Milk is already on your list" when it's already there.
     It returns a one-line message for the shortcut's notification.
- **It can only add to the list**, only in the key's own household. It can't read the list, check off, delete or reach another household. The secret key stays unused.
- `anon` may execute `add_from_token` and nothing else; it still has no table access. Signed-in users read their own keys through RLS (never the hash) and change them only through `create_access_key` and `revoke_access_key`.
- **API:** `POST /api/list` with `Authorization: Bearer <key>` and `{ "input": "eggs" }` replies `200 { message }`, `400` for missing or bad input, `401` for a missing, wrong or revoked key.
- **The shortcut is named "Add to TapTracker"** (ADR 0001 and 0004 call it "TapTracker Add"), because Siri runs a shortcut by saying its name: "Hey Siri, add to TapTracker". With no input it asks "What do you need?"; sticker automations will pass their input instead.
- **Stickers (M2b)** add `{ "tagId": … }` to the same endpoint and a sibling function that reuses the key check and the add-to-list step (`private.access_key_household`, `private.add_item_to_list`); the tag lookup is the only new part.

## Consequences

- A leaked key can add groceries to one household's list until it's revoked; it can't read anything. The Connect Shortcuts page shows each key's last use, so a stray key is easy to spot.
- 32 random bytes can't be guessed, so there's no rate limiting for now. Vercel's and Supabase's own limits apply.
- Everything a key can do is in one SQL function with pgTAP tests, in the same place as the rest of the household rules (ADR 0003).
- `010-structure.sql` allows exactly one function for `anon`: `add_from_token`. Any other is a test failure.
- A household member's key stops working if they leave the household.
