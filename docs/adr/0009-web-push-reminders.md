# ADR 0009: Reminders also arrive as web push, sent by an hourly job with its own key

Status: accepted · 2026-12-02 · partly replaced by [ADR 0011](0011-added-item-notifications.md) (2026-12-04)

> **Replaced by ADR 0011:** "The notification never names items or counts" still applies to morning reminders, but notifications that something was added name the item. `anon` may also execute ADR 0011's job-key function. The original text is kept below.

Replaces these parts of earlier ADRs:

- **ADR 0003:** the service key as something reminders use. The reminder job uses a narrow job key instead, and the service key stays unused.
- **ADR 0005, ADR 0006 and ADR 0008:** the exact list of functions `anon` may execute, which gains the three reminder functions below.
- **The roadmap's order:** M4b comes **before** the two-week trial, not after it.

ADR 0008 still decides what counts as running low, and how items are added. Research: [web push and scheduling](../research/web-push-and-scheduling.md).

## Context

ADR 0008 put reminders on a Running low page, which people see only when they open the app. The roadmap then planned web push after a two-week trial of that page. The user chose to build push first, so the trial covers what they'll really use. The cost is that push may send unhelpful suggestions before anyone knows whether the predictions are good, and the trial will mix up prediction mistakes and notification problems.

Push needs three new things: subscriptions saved per device, a job that runs on a schedule, and some way for that job to reach every household's data. The rule that one household never sees another's data still applies.

## Decision

### On the iPhone

- **Regular web push with a small service worker** that only shows notifications. It caches nothing and doesn't make the app work offline. Declarative web push isn't used yet, because its documentation is incomplete and inconsistent.
- **People turn reminders on themselves**, by tapping a button in the installed Home Screen app. It needs a saved household time zone, so reminders arrive in the household's morning.
- **The notification never names items or counts.** It says "Some items may be running low. Tap to check." and opens Running low. Every push shows it, as iOS requires.
- **At most one a day per household**, between 9:00 and 11:59 in its time zone, and only when at least one item is running low (ADR 0008). An item can cause a reminder each day until it's added, hidden, bought or too overdue.
- **A test button** sends a notification to the person's own devices, at most once a minute.

### Subscriptions

- **`push_subscriptions` has `household_id`, the person, their sign-in session, the push address and its keys.** Members can see only whether their own reminders are on, never the address or keys. Changes go through database functions, which accept only `https://*.push.apple.com` addresses.
- **Signing out deletes that session's subscriptions on the server** before the session ends, so it works even if the phone can't unsubscribe.
- **Before sending, the job checks** that the person's session still exists and that they still belong to the household. When the app opens, it removes another person's subscription from the phone. Subscriptions are never handed to a new person.
- **Apple's reply decides what's kept:** 410 or 404 deletes the subscription. 403, 429 and 5xx are recorded as failures, and the next day tries again.

### The job

- **Vercel Schedules calls a reminder route every hour, in UTC.** The app works out each household's local time, so no time zone, which could hint at a location, goes in this public repo. Vercel sends `CRON_SECRET`, and the route checks it first.
- **The job reads through three `anon` functions** that check a separate job key against a hash kept in Supabase Vault: one lists households with reminders, one claims a household's local day and returns only what that household's reminder needs, and one records the result. Each household's prediction uses only its own data.
- **One claim per household per local day**, made before sending, so a late, repeated or overlapping run sends nothing twice. Records are kept for 30 days. If a run fails after claiming, that day's reminder is skipped.
- **Failures can be seen:** the job records the outcome, the Running low page shows when it last checked, and the route returns an error when anything failed, which shows in Vercel's run history.

### Secrets

- **The private push key, `CRON_SECRET` and the job key** live in Vercel's settings and the user's password manager. The job key's hash lives in Vault. None go in the repo, a migration or a chat. The public push key isn't secret.

## Consequences

- **A leaked job key** would let someone read every household's push addresses and the data reminders use, and claim days so reminders are skipped. They couldn't send pushes without the private push key, or reach other tables. Replacing the key and its Vault hash stops this.
- **A leaked private push key** would let someone send notifications to subscribed devices if they also had the addresses. Replacing it means everyone turns reminders on again.
- Vercel Schedules is in beta and its limits may change. The route works the same if something else calls it, such as Supabase Cron.
- Each person on each phone turns reminders on separately. Signing out turns them off for that phone.
- The roadmap now has M4b before the trial. Prediction accuracy is still unknown.
