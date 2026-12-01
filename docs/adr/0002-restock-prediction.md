# ADR 0002: Restock prediction learns from check-offs, blended with a public-data prior

Status: accepted · 2026-11-12 · partly replaced by [ADR 0007](0007-predictions-on-load.md) (2026-11-30)

> **Replaced by ADR 0007:** the public data sources under "Prior", the shelf-life cap, the nightly job and stored `predicted_runout_at`, and the seeded lookup table. The sticker-tap refinement moves from M3 to later. The moving average and 4-interval blend still apply; the blend is used only when there's a starting estimate. The original text is kept below.

## Context

We want "milk runs out in about 2 days" from very little data: a new user has no history, and even an active one buys an item only a few times a month. The prediction should be explainable to the user.

Two events tell us about an item's rhythm:

- **Check-off** (`restock_events`): the item was bought. Comes from checking it off the list.
- **Tap** (`tag_taps`, ADR 0001): someone said "we need this", usually because it ran out or is about to.

A sticker tap is not a purchase. Treating it as one would learn when people notice, not when they buy.

## Decision

- **History:** an exponentially weighted moving average of the days between check-offs, so recent habits count more than old ones. Two check-offs on the same day count once.
- **Prior (cold start):** days per package from public data: package size (Open Food Facts) ÷ typical consumption for the category (USDA / BLS food consumption data), scaled by household size.
- **Blend:** the prior's weight falls linearly to zero over the first 4 observed intervals.
- **Cap:** the interval never exceeds the item's shelf life (USDA FoodKeeper), so perishables get flagged before they spoil.
- **Later refinement (M3):** the time from a check-off to the next tap is how long the item actually lasted. When enough of those pairs exist, they can replace check-off gaps, which also include delay before shopping. Same function signature, with an added optional input.
- The pure function is `predictRestock` in `packages/shared/src/prediction/`. A nightly `pg_cron` job (Edge Function) runs it per item and stores `predicted_runout_at`; clients read the stored value.

## Consequences

- No ML infrastructure; behaviour is unit-tested and easy to explain ("you usually buy eggs every 9 days").
- Free-text one-off list entries (ADR 0003) have no item and produce no predictions.
- The public-data priors need a small seeded lookup table (category → typical days, shelf life), built in M3.
- If prediction quality is poor with real data, replace the function behind the same signature with a new ADR.
