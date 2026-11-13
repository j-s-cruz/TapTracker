# ADR 0003: Data belongs to a household, enforced by row-level security

Status: accepted · 2026-11-12

## Context

A grocery list is usually shared by a household. Clients (the PWA, Shortcuts through the token API, later the native app) reach Supabase directly or through thin API routes, so the database itself must stop one household from reading another's data. It's a deliberately small tenant model: one flat level, no hierarchy, no platform admins.

## Decision

Tables, each household data table with a `household_id` column:

| Table                    | Holds                                                                                                                                                     |
| ------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `households`             | One per household                                                                                                                                         |
| `household_members`      | `household_id`, `user_id`, `role` (`owner` / `member`)                                                                                                    |
| `items`                  | Things the household tracks (Milk 2%), with optional category and package size                                                                            |
| `list_entries`           | What's on the list now: an `item_id` or free text for one-offs, quantity, note, `source` (`manual` / `tag` / `shortcut` / `prediction`), checked-off time |
| `restock_events`         | Check-offs of tracked items: the purchase history predictions learn from (ADR 0002)                                                                       |
| `tags`                   | Sticker `tag_id` → item (ADR 0001)                                                                                                                        |
| `tag_taps`               | Every tap with its time, including taps that hit a duplicate                                                                                              |
| `predictions`            | Latest `predicted_runout_at` and interval per item                                                                                                        |
| `personal_access_tokens` | Hashed tokens for Shortcuts, per user, revocable (ADR 0004)                                                                                               |

- Every signed-up user gets a household automatically; inviting others is a later feature.
- RLS on every table: a row is visible and writable only when `household_id` is one of the caller's households, through one `security definer` helper (`private.user_household_ids()`). Tokens are visible only to their own user.
- Only owners manage members; owners and members manage items, tags and the list.
- At most one open list entry per item (a partial unique index), which is how duplicate taps are refused.
- Every table ships with a pgTAP test (`supabase test db`) proving cross-household reads and writes fail.
- The service key is used only by server code (token API, prediction job, reminders), never in a client.

## Consequences

- Sharing a list is a membership row, with no data copying.
- No shared server-side caching of household data in Next.js; pages read per request as the signed-in user.
- Token API routes look up the token's user, then run their queries scoped to that user's households, so the same RLS rules apply.
