# ADR 0008: Reminders are in the app, not in Shortcuts

Status: accepted · 2026-12-01 · partly replaced by [ADR 0009](0009-web-push-reminders.md) (2026-12-02)

> **Replaced by ADR 0009:** "`anon` may still execute exactly `add_from_token` and `add_tag_from_token`": the three reminder job functions are added, and access keys still can't use them. ADR 0009 is the push ADR this one asks for, and it comes before the two-week trial. Everything else here still applies. The original text is kept below.

Replaces these parts of earlier ADRs:

- **ADR 0004:** `GET /api/running-low` and the daily Shortcuts reminder that calls it. Web push stays as the later step.
- **ADR 0007:** the consequence that M4's `running-low` check needs limited read access for access keys. Its calculation, dates and wording stay.

It also corrects ADR 0005, whose rules stay the same: access keys can still only add items.

## Context

ADR 0004 planned a daily Shortcuts automation that asks the server what's running low. Every phone would need more shortcuts, an automation and a key. Access keys can only add items (ADR 0005), so the key would also need new access to purchase history. If it leaked, it would reveal buying habits and, through the time zone, roughly where the household is. Shortcuts may also be unable to show a list of choices when an automation runs on a locked phone, because Apple's guide doesn't say.

The app already has a signed-in user, RLS, the prediction code and one-tap adding.

## Decision

### The page

- **A "Running low" page (`/running-low`) shows items that may run low soon, and a link on the list page opens it.** The link shows how many there are.
- **It's read as the signed-in user, so RLS applies, and every query is also limited to one household:** their first, as on the list page. It's calculated for each request and never cached on the server (ADR 0003, ADR 0007). It needs no new table, database function, key access or secret.
- **The API row limit can't leave items out,** because items, hidden items and open list entries are all loaded in pages. If the page can't load them all, it shows an error. It never says that nothing is running low.
- **The calculation is shared with the Items page.** The rule below is in `packages/shared`, and the wording, order and time zone fallback are the Items page's own.
- **The link must never get in the way of the list.** It's always there, and its count loads separately in space kept for it. If the count fails, the link shows no number.

### What counts as running low

- **Enough history:** at least 3 purchase days without a starting estimate ("Learning" or "Usually"). One gap isn't a habit. Predictions that use a starting estimate don't count, so adding estimates later needs its own decision here.
- **When it starts:** 2 days before the predicted day. Days are in the household's time zone. If it's missing or unsupported, the page uses UTC, says so and links to the setting.
- **When it stops:** when the item is overdue by more than its interval, kept between 3 and 7 days. A 5-day item still shows when it's 5 days overdue, but not 6. The Items page still shows it, and the next check-off recalculates it.
- **Left out:** hidden items and anything already on the list, either as the item or as a one-off with the same name (ignoring capitals and spaces at either end). Before this, hiding an item affected only Recent and Frequent. Adding it from the Add screen still unhides it.
- **Wording:** the same honest wording as the Items page. It says these are estimates from past check-offs, and never says that an item has run out.
- **Nothing is saved about what was shown,** so an item can show each day until it's added, hidden, bought or too overdue.

### Adding

- **Nothing is added unless the person taps + for that item.** There's no "Add all". Undo removes that entry, as on the Add screen.
- **It adds the exact item by its ID,** with the action the Add screen uses. The database still refuses a second open entry for an item.
- **Nothing carries over to another user.** Cache Components keeps a hidden page's state, so the page resets when the user changes. Leaving it clears its message and Undo, and any result that arrives after that is ignored. Test this with two accounts and no reload.

## Consequences

- There's nothing to set up on each phone. Anyone who can sign in and belongs to the household can use it. Household invites, and sign-in emails to other people, are still to come.
- **Until web push (M4b), people only see reminders when they open the app.** M4b's notification can open this page. It needs its own ADR for push and for its scheduled job, which this ADR gives no access to.
- Loading the list page also does the small calculation for the count. If it slows the list or check-offs, we'll decide whether to keep only the link.
- Access keys stay add-only, and `anon` may still execute exactly `add_from_token` and `add_tag_from_token`.
- **Correction to ADR 0005:** a leaked add-only key can reveal a little. Adding an item can reply "already on your list", so someone with the key can find out whether a particular item is there.
- Nobody knows yet how accurate the predictions are. Using the page for about two weeks will show whether the suggestions are useful, not whether the predictions are accurate.
