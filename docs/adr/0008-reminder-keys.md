# ADR 0008: Reminder keys can read what may run low; add-only keys can't

Status: accepted · 2026-12-01

Replaces these parts of earlier ADRs:

- **ADR 0005:** "It can only add to the list" and "it can't read anything", for reminder keys. It also corrects what a leaked add-only key reveals (below).
- **ADR 0005 and ADR 0006:** the exact list of functions `anon` may execute, which gains one.

ADR 0007 still decides the calculation and the wording.

## Context

The daily Shortcuts reminder (ADR 0004) calls `GET /api/running-low` with an access key. Access keys could only add items (ADR 0005), and people made their keys on a page that promised that. The calculation is in `packages/shared` (ADR 0007), so the server needs some purchase history to run it. Supabase's secret key could read that history, but it bypasses RLS for every household.

## Decision

### Keys

- **There are two kinds of key:** add-only, and reminder keys that can also read what may run low. `access_keys.can_read_running_low` is false by default, so **every existing key stays add-only**. The kind is chosen when the key is made and never changes.
- **`create_reminder_key(key_name)`** makes a reminder key for a signed-in member. It reuses `create_access_key`, which still makes add-only keys.

### Reading

- **`running_low_from_token(key)`** is a `security definer` function that `anon` may execute. It uses the same key check as adding (`private.access_key_household`), so a revoked key, or one whose owner has left the household, fails with `28000`. An add-only key fails with `42501`. The API replies `401` and `403`. Only a successful read updates the key's last use.
- **It reads only the key's own household, and returns one JSON value:** the saved time zone, and the name and newest 20 check-off times of each eligible item. One value, not one row per item, so the API's row limit can't leave items out.
- **An item is eligible if** it isn't hidden, has at least 2 check-offs, and isn't on the list, either as the item or as a one-off with the same name (ignoring capitals and spaces at either end).
- **The server does the calculation** with the same shared code as the Items page. There's no second version in SQL, and the secret key stays unused. Check-off times are needed because the calendar day depends on the time zone, which only the shared code works out (ADR 0007).
- **`GET /api/running-low` is never cached.** It replies with text and item names, not check-off times.

### What counts as running low

- **Enough history:** at least 3 purchase days ("Learning" or "Usually"). One gap isn't a habit, so it never causes a reminder. Starting estimates don't either.
- **When it starts:** 2 days before the predicted day. Days are in the household's time zone, or UTC when that's missing or unsupported, and the reply says so.
- **When it stops:** when the item is overdue by more than its interval, kept between 3 and 7 days. A 5-day item still gets a reminder when it's 5 days overdue, but not 6. The Items page still shows it. The next check-off recalculates it.
- **Hidden items don't get reminders.** Before this, hiding only affected Recent and Frequent. Adding an item still unhides it.
- **Wording:** the same honest wording as the Items page. It never says that an item has run out, and it says these are estimates from past check-offs.
- **Nothing is saved about past reminders,** so an item can appear each day until it's added, hidden, bought or too overdue.

### Adding

- **Nothing is added unless the person chooses it.** The daily automation only notifies. A second shortcut, "Restock TapTracker", shows the items with none selected, and sends each chosen name to the existing `POST /api/list`.
- **Only names that `POST /api/list` would keep exactly the same can be chosen.** It drops a final full stop, for example, so "Vitamin B." would otherwise become a new item. Other items are still shown, with a note to add them in the app.

## Consequences

- **A leaked reminder key** also lets someone read what the function returns. The publishable key isn't a secret, so they can call the function without our API. They'd see eligible item names, up to 20 exact check-off times for each, and the time zone. That reveals buying habits and a rough location. They could also add items. They couldn't see notes, emails, members or other households, or check off or delete anything. Revoking the key stops this at once. The Connect Shortcuts page says what each kind of key can do.
- **A leaked add-only key reveals a little too.** Adding an item can reply "already on your list", so someone can find out whether a particular item is there. ADR 0005 missed this.
- `anon` may execute exactly `add_from_token`, `add_tag_from_token` and `running_low_from_token`. `010-structure.sql` fails if there's any other. `anon` still has no table access.
- Using reminders means making a new key and pasting it into both shortcuts. Don't share those shortcuts, because the key is typed into them.
- Each call repeats the same small calculation as the Items page. There's no job or saved prediction.
- Web push (M4b) needs its own ADR. This one doesn't give a scheduled job access to anything.
