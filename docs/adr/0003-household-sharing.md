# ADR 0003: Data belongs to a household, enforced by row-level security

Status: accepted · 2026-11-12 · partly replaced by [ADR 0007](0007-predictions-on-load.md) (2026-11-30), [ADR 0009](0009-web-push-reminders.md) (2026-12-02) and [ADR 0010](0010-household-invites.md) (2026-12-04)

> **Replaced by ADR 0007:** there's no `predictions` table, and no prediction job that uses the service key. ADR 0007 also adds household settings, changed only through a database function, so members still can't edit `households` directly.
>
> **Replaced by ADR 0009:** reminders don't use the service key either. The reminder job uses its own narrow job key, so the service key isn't used at all.
>
> **Replaced by ADR 0010:** "inviting others is a later feature." People now join a household through a one-time invite link. The original text is kept below.

## Context

A grocery list is usually shared by a household. Clients (the PWA, Shortcuts through the token API, later the native app) reach Supabase directly or through thin API routes, so the database itself must stop one household from reading another's data. It's a deliberately small tenant model: one flat level, no hierarchy, no platform admins.

## Decision

Tables, each household data table with a `household_id` column:

| Table               | Holds                                                                                                                                                     |
| ------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `households`        | One per household                                                                                                                                         |
| `household_members` | `household_id`, `user_id`, `role` (`owner` / `member`)                                                                                                    |
| `items`             | Things the household tracks (Milk 2%), with optional category and package size                                                                            |
| `list_entries`      | What's on the list now: an `item_id` or free text for one-offs, quantity, note, `source` (`manual` / `tag` / `shortcut` / `prediction`), checked-off time |
| `restock_events`    | Check-offs of tracked items: the purchase history predictions learn from (ADR 0002)                                                                       |
| `tags`              | Sticker `tag_id` → item (ADR 0001)                                                                                                                        |
| `tag_taps`          | Every tap with its time, including taps that hit a duplicate                                                                                              |
| `predictions`       | Latest `predicted_runout_at` and interval per item                                                                                                        |
| `access_keys`       | Hashed keys for Shortcuts, per user, revocable (ADR 0004; named and specified in ADR 0005)                                                                |

- Every signed-up user gets a household automatically; inviting others is a later feature.
- RLS on every table: a row is visible and writable only when `household_id` is one of the caller's households, through one `security definer` helper (`private.user_household_ids()`). Tokens are visible only to their own user.
- Only owners manage members; owners and members manage items, tags and the list.
- At most one open list entry per item (a partial unique index), which is how duplicate taps are refused.
- **Writes (M1):** members write `items` and `list_entries` directly; RLS checks the household on every insert, update and delete. Column grants leave out `household_id` on update (rows can't move between households) and `checked_off_at`. `households`, `household_members` and `restock_events` are read-only: the sign-up trigger and `check_off_list_entry` write them, so memberships and purchase history can't be forged. (A project with complex roles would route every write through functions; household members are equals, so RLS on direct writes is as safe here.)
- References to an item use a composite key `(household_id, item_id)`, so the database refuses an entry or purchase pointing at another household's item, even for code that bypasses RLS.
- Every table ships with a pgTAP test (`supabase test db`) proving cross-household reads and writes fail.
- The service key is used only by server code (prediction job, reminders), never in a client. The token API doesn't use it: a database function checks the access key (ADR 0005).

## Consequences

- Sharing a list is a membership row, with no data copying.
- No shared server-side caching of household data in Next.js; pages read per request as the signed-in user.
- Token API routes call a `security definer` function that checks the access key and acts only in the key's household (ADR 0005).
