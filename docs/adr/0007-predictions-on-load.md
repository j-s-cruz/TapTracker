# ADR 0007: Predictions are calculated on page load, mainly from check-offs

Status: accepted · 2026-11-30 · partly replaced by [ADR 0008](0008-in-app-reminders.md) (2026-12-01)

> **Replaced by ADR 0008:** the consequence that M4's `running-low` check needs limited read access for access keys. M4a's reminders use the signed-in user instead, so keys stay add-only. The original text is kept below.

> **Update, 2026-11-30:** M3 ships with no starting estimates. Milk's was skipped, which this ADR allows, because the Items page works without it. It would affect milk only until there are 5 purchase days, its figure hasn't been confirmed, and a national average could be quite wrong for a household. It's on the roadmap under Later, and the rules below still apply if it's added.
>
> The number of people is **hidden on the Household page** until something uses it. The database field, `update_household_settings` and their tests stay. Saving a time zone sends the saved number of people back unchanged, because leaving it out would clear it. The original text is kept below.

Replaces these parts of earlier ADRs:

- **ADR 0002:** the nightly job and stored `predicted_runout_at`, the planned public data sources and seeded lookup table, and the shelf-life cap. Moves its sticker-tap refinement from M3 to later. The moving average and the 4-interval blend stay; the blend applies only when there's a starting estimate.
- **ADR 0003:** the `predictions` table, and the prediction job as a use of the service key.

## Context

ADR 0002 planned a nightly job that would save each item's run-out date. But `predictRestock` doesn't use the current time. Its result changes only when its inputs or the code change. Only the "today" and "overdue" labels depend on the date. A job would add a secret that bypasses RLS, something to monitor, and dates that are out of date after each check-off or undo. It wouldn't make predictions more accurate.

ADR 0002 also expected public data to give most items a starting estimate. We checked 18 common groceries ([research](../research/canadian-grocery-data.md)). Only plain milk had a Canadian figure good enough for even a rough estimate, and it hasn't been checked against the original table. The data shows food available per person, not how often a household buys something. Shelf life is a safety or quality limit, not a buying habit.

## Decision

### Calculation

- **Predictions are calculated on the server for each request,** as the signed-in user. There's no `predictions` table, nightly job or new secret. "Today" is read after `connection()`, behind `<Suspense>`. Household data is never cached on the server (ADR 0003).
- **Purchase history comes from a `security_invoker` view,** so RLS still applies. It returns one row per item with its newest 20 check-offs, so the API row limit can't silently cut off an item's purchases. The app loads items in pages, so that limit can't leave items out either. Older check-offs don't count. Same-day repeats use some of the 20, but still count as one purchase day.
- **Only check-offs count as purchases.** Sticker taps don't. Using the time from a check-off to the next tap waits until there are enough real pairs, and will need its own plan.
- **Undo needs no extra step.** It already deletes the purchase, so the next calculation leaves it out. Undoing the only check-off removes the date.
- **History ignores quantity.** Each purchase day counts once, so buying extra can make the next date too early.

### Dates

- **Each household has one saved time zone.** The app can suggest the device's time zone, but a member must save it. Until then, the app uses UTC and says so.
- **Purchases are grouped by calendar day in that time zone.** Run-out dates are calendar dates, not times, so daylight saving can't move them. Changing the time zone regroups past purchases.
- **No date is shown before the first check-off.** Intervals use whole days, and dates say "around". An item is overdue from the day after its date. This means it's past the predicted date, not that it has definitely run out.

### Wording

An interval is the time between two purchase days. The wording depends on how many there are, not on `confidence: "history"`.

| Purchase days | With a starting estimate                                     | Without one                              |
| ------------- | ------------------------------------------------------------ | ---------------------------------------- |
| 0             | Estimated days, labelled rough; no date                      | "Not enough data yet"                    |
| 1             | Estimated days and date, labelled rough                      | "Not enough data yet"                    |
| 2             | "Learning", from both purchases and a national average; date | "Bought N days apart, once so far"; date |
| 3–4           | Same as 2                                                    | "Learning: about every N days"; date     |
| 5 or more     | "Usually bought every N days"; date                          | "Usually bought every N days"; date      |

- `predictRestock` will accept a missing starting estimate. With no intervals and no estimate, there's no prediction. With intervals but no estimate, it uses only history. It still throws when there are no purchases, so callers handle that first. Existing tests stay unchanged.

### Starting estimates

- **Only plain milk can have one, and only if the original Statistics Canada table confirms the figure.** The research total is 51.22 L per person in 2025 (3.25%, 2%, 1% and skim milk). Someone must check all four values, their notes and the release date before the figure goes into the app. If they can't be confirmed, M3 ships with no starting estimates. If any differ, update the research and decide again before using them.
- **If we use numbers from Ontario's copy,** someone must also read its official licence first, and we credit both sources. If we take them from the original table, we credit only Statistics Canada.
- **The estimate** is the amount bought ÷ (51.22 ÷ 365 × people). The amount is the pack size times the latest purchase's quantity, or a quantity of 1 if that's missing.
- **Never guess missing details.** If the number of people is missing, or the pack size is missing or unclear, there's no estimate. Milk sizes must use litres or millilitres. Typical sizes in the research are never used as defaults.
- **Name matching is cautious.** "2% milk" matches. Oat, coconut, chocolate and condensed milk, buttermilk and milk chocolate don't. A member can correct the match to "Milk" or "No public estimate". Corrections are saved in `items.category`; the app's guesses aren't. Other existing categories don't count as corrections.
- **The figure would be a versioned constant in `packages/shared`,** stored with its year, source and calculation. It's public reference data, not household data. Keeping it out of the database avoids an exception to the rule that every table has `household_id`. Review it after each new data release.
- **Any item using the estimate says it's a rough estimate from a national average.** This includes blended results. While any such item is shown, the Items page also shows this credit: "Adapted from Statistics Canada, Table 32-10-0054-01, Food available in Canada, [reference date]. This does not constitute an endorsement by Statistics Canada of this product." Fill in the date from the checked source. Don't use Statistics Canada's logo, or its name in any way that suggests endorsement.
- **Eggs wait** for a suitable shell-egg figure. The Canadian one also counts processed eggs. Adding a starting estimate for any other item needs new research and a new ADR.

### Shelf life

- **Shelf life doesn't limit predictions.** `predictRestock` keeps its optional `shelfLifeDays` input so existing calls and tests still work, but the app doesn't use it. Any spoil-by or food-safety feature needs its own decision and must be shown separately from buying habits.

### Household settings

- **Number of people (1–20) and time zone are optional, with no saved defaults.** Any member can change them, because everyone in a household already shares the list.
- **Members still can't edit `households` directly** (ADR 0003). One `security definer` database function checks that the caller belongs to the household and that the values are valid, then saves both settings. `anon` can't run it. Its tests cover both roles and prove that a member of household A can't read or change household B's settings.

## Consequences

- A check-off, undo or settings change affects the next calculation, with no job to run or monitor. Each visit to the Items page repeats a small calculation.
- Most items need check-offs on two different days before they have a prediction. Even if it's confirmed, the milk estimate may be quite wrong for a household. Nobody has compared it with real purchases.
- M3 doesn't give any new access to `anon` or access keys. Today, keys can only add items (ADR 0005), so M4's `running-low` check needs an ADR for limited read access. It can use the same calculation without the service key.
- M4 push notifications will still need something to run on a schedule. M4 decides what that is and how it stays secure.
- The native app can use the same calculation from `packages/shared`.
