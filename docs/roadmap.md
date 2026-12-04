# Roadmap

Each milestone ends with something you can use on your own iPhone. First client: the web app as a PWA, plus iOS Shortcuts for sticker taps (ADR 0004).

| Milestone            | Done when                                                                                                                                                                                                                                                                                                                                            |
| -------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **M1 · The list**    | Sign in on the iPhone, add the app to the Home Screen, add items by typing (autocomplete, free-text one-offs) and check them off in the store. Deployed to Vercel + hosted Supabase, with household RLS.                                                                                                                                             |
| **M2 · Tap to add**  | Tapping a sticker adds its item to the list silently through Shortcuts, with an "added" notification. Tokens and stickers are managed on a "Connect Shortcuts" page. Siri can add by voice.                                                                                                                                                          |
| **M3 · Predictions** | An Items page shows how often each item is bought and when it may run out, once there's enough history. Predictions are calculated when the page loads (ADR 0007). Every item learns only from check-offs; M3 has no starting estimates.                                                                                                             |
| **M4 · Reminders**   | A Running low page in the app shows items that may run out soon, and you choose what to add (ADR 0008). Web push for the installed PWA says when to look (ADR 0009). Household members can be invited, and are told when items are added (ADR 0010, ADR 0011). Then a two-week trial.                                                                |
| **Faster adding**    | After M3, building on the Add screen (task 4b): bundles that add several items at once ("Taco night"), barcode scan and product search via Open Food Facts (a JS scanner library, since iPhone Safari has no built-in barcode detection).                                                                                                            |
| **Later**            | Native Expo app (once the Apple Developer account is worth paying for), history charts, milk's starting estimate and the number of people it needs (M3 task 7, ADR 0007), merging two households, switching between households. Household invites and "added" notifications moved to M4c; SMS is out, because it costs money per message (ADR 0011). |

## M1 tasks (done 2026-11-13)

1. Supabase schema: `households`, `household_members`, `items`, `list_entries`, `restock_events` + RLS + isolation tests (ADR 0003). ✓
2. Hosted Supabase project (free tier) and Vercel deploy of `apps/web` at https://taptracker.vercel.app. ✓
3. Sign-in on the web with a 6-digit email code (not a magic link: see ADR 0004), creating a household on first sign-in. ✓
4. Mobile-first list page: "Add item…" box with autocomplete, free text, quantity and note; check-off writes a restock event. ✓
   4b. Add screen modeled on MyFitnessPal's mobile app: a + button opens Recent/Frequent, one-tap add with Undo, history-first search, swipe to hide (replaces the inline box). ✓
5. PWA polish: Home Screen install tested on the iPhone, app icon, safe-area layout, swipe-to-hide. ✓

## M2 tasks

Access keys are what earlier docs call personal access tokens (ADR 0005).

**M2a · Keys, API and Siri** (done 2026-11-28: live, Siri shortcut tested on the iPhone)

1. `access_keys` (hashed) with RLS and tests; `add_from_token` checks a key and adds to its household's list (ADR 0005). ✓
2. `POST /api/list` with `{ input }`, key-authenticated, replying "already on your list" for duplicates (ADR 0001). ✓
3. "Connect Shortcuts" page: create/revoke keys, step-by-step setup of the "Add to TapTracker" shortcut for Siri. ✓

**M2b · Stickers** (done 2026-12-04: live, a real sticker tested on the iPhone)

4. `tags` + `tag_taps` tables with RLS and tests; `{ tagId }` on `POST /api/list`; link stickers to items on the Connect Shortcuts page. ✓
5. The per-sticker NFC automation steps, and the `/t/<tagId>` page for background tag reading (ADR 0001). The automation sends the sticker URL through the same shortcut (ADR 0006). ✓
6. Write the first stickers with `https://taptracker.vercel.app/t/<tagId>`. ✓ Tested 2026-12-04: the sticker automation adds the item. Writing the URL on the sticker is optional, since the automation recognises the sticker itself; it only adds the web-page fallback for phones without the automation.

## M3 tasks (done 2026-12-01: live, tested on the iPhone)

Each task was its own PR into the `m3` branch. The hosted migrations were applied first, then PR 11 merged `m3` into `main`.

1. Research on Canadian data for starting estimates (`docs/research/canadian-grocery-data.md`). ✓
2. Decisions: ADR 0007 and these docs. ✓
3. Prediction logic in `packages/shared`: optional starting estimates, calendar days in the household's time zone, and the wording states. Tests first. ✓
4. Database: the purchase history view, and household settings with the function that saves them. Cross-household tests first. ✓
5. Household page: number of people and time zone. The number of people is now hidden, because nothing uses it without a starting estimate. ✓
6. Items page: predictions from check-offs. ✓
7. Milk's starting estimate, with name matching, pack sizes and corrections. **Skipped for M3 (2026-11-30) and moved to Later.** It still needs the original Statistics Canada table to confirm its figure (ADR 0007).

## M4 tasks

**M4a · Reminders in the app** (approved 2026-12-01). Each task is its own PR into `main`. No migrations or hosted changes.

1. Decisions: ADR 0008 and these docs.
2. The running-low rule in `packages/shared`, and loading its data as the signed-in user. Tests first.
3. The Running low page with one-tap add and Undo, and the link with a count on the list page. Test it with two accounts and no reload.

**M4b · Web push** (approved 2026-12-02; ADR 0009). Moved **before** the trial (decided 2026-12-02), so the trial covers notifications too. Each task is its own PR into `main`. Each hosted step needs its own OK, in the order of ADR 0009.

1. Decisions: ADR 0009, `docs/research/web-push-and-scheduling.md` and these docs.
2. Database: push subscriptions, reminder runs and the job's functions. Cross-household tests first.
3. Turning reminders on: the card on Running low, the service worker, saving and removing subscriptions, cleanup on sign-out, and a test notification. Test it with two accounts and no reload.
4. The hourly job and its Vercel schedule. Merging it starts the schedule.

**M4c · Sharing a household** (approved 2026-12-04; ADR 0010, ADR 0011). Before writing stickers and before the trial. Each task is its own PR into `main`, and each hosted step needs its own OK.

1. Decisions: ADR 0010, ADR 0011 and these docs.
2. Database: invites, joining, the members list, removing and leaving. Cross-household tests first.
3. Household page members and invite link, and the `/join` page. Test it with two accounts and no reload. The user sets up the Gmail account for sign-in emails (`supabase/README.md`) before a real invite.
4. Database: the queue of added items and the job-key function that claims them. Cross-household tests first.
5. Sending "added to your list" notifications, grouping, the per-device setting and the hourly catch-up.

**Then the trial:** use TapTracker for about two weeks, and note which suggestions were useful, wrong, too early or too late, and whether each came from a notification or from opening the app.
