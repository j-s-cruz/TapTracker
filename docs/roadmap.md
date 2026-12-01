# Roadmap

Each milestone ends with something you can use on your own iPhone. First client: the web app as a PWA, plus iOS Shortcuts for sticker taps (ADR 0004).

| Milestone            | Done when                                                                                                                                                                                                                                                                                                                                           |
| -------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **M1 · The list**    | Sign in on the iPhone, add the app to the Home Screen, add items by typing (autocomplete, free-text one-offs) and check them off in the store. Deployed to Vercel + hosted Supabase, with household RLS.                                                                                                                                            |
| **M2 · Tap to add**  | Tapping a sticker adds its item to the list silently through Shortcuts, with an "added" notification. Tokens and stickers are managed on a "Connect Shortcuts" page. Siri can add by voice.                                                                                                                                                         |
| **M3 · Predictions** | An Items page shows how often each item is bought and when it may run out, once there's enough history. Predictions are calculated when the page loads (ADR 0007). Every item learns only from check-offs; M3 has no starting estimates.                                                                                                            |
| **M4 · Reminders**   | A daily Shortcuts automation notifies you of items running low and offers to add them. Then web push for the installed PWA.                                                                                                                                                                                                                         |
| **Faster adding**    | After M3, building on the Add screen (task 4b): bundles that add several items at once ("Taco night"), barcode scan and product search via Open Food Facts (a JS scanner library, since iPhone Safari has no built-in barcode detection).                                                                                                           |
| **Later**            | Native Expo app (once the Apple Developer account is worth paying for), household invites, history charts, milk's starting estimate and the number of people it needs (M3 task 7, ADR 0007), text household members when something is added to the list (SMS costs money per message and needs phone-number consent; compare with free push first). |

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

**M2b · Stickers** (tasks 4–5 live 2026-11-30; real stickers not written or tested on the iPhone yet)

4. `tags` + `tag_taps` tables with RLS and tests; `{ tagId }` on `POST /api/list`; link stickers to items on the Connect Shortcuts page. ✓
5. The per-sticker NFC automation steps, and the `/t/<tagId>` page for background tag reading (ADR 0001). The automation sends the sticker URL through the same shortcut (ADR 0006). ✓
6. Write the first stickers with `https://taptracker.vercel.app/t/<tagId>`.

## M3 tasks

Each task is its own PR into the `m3` branch. Once all of M3 is done, one final PR merges `m3` into `main`. The hosted migrations go first (`supabase/README.md`).

1. Research on Canadian data for starting estimates (`docs/research/canadian-grocery-data.md`). ✓
2. Decisions: ADR 0007 and these docs. ✓
3. Prediction logic in `packages/shared`: optional starting estimates, calendar days in the household's time zone, and the wording states. Tests first. ✓
4. Database: the purchase history view, and household settings with the function that saves them. Cross-household tests first. ✓
5. Household page: number of people and time zone. The number of people is now hidden, because nothing uses it without a starting estimate. ✓
6. Items page: predictions from check-offs. ✓
7. Milk's starting estimate, with name matching, pack sizes and corrections. **Skipped for M3 (2026-11-30) and moved to Later.** It still needs the original Statistics Canada table to confirm its figure (ADR 0007).

## M4 tasks

**M4a · Shortcuts reminders** (approved 2026-12-01). Each task is its own PR into `main`. The hosted migration goes after task 2 is merged and before tasks 3 and 4 are (`supabase/README.md`).

1. Decisions: ADR 0008 and these docs.
2. Database: reminder keys and `running_low_from_token`. Cross-household tests first.
3. The running-low rule in `packages/shared`, and `GET /api/running-low`. Tests first.
4. Connect Shortcuts page: choose the kind of key, and the steps for the "Check TapTracker" and "Restock TapTracker" shortcuts. Try the steps on an iPhone before writing them up.

Then use it for about two weeks, and note which reminders were useful, wrong or too frequent.

**M4b · Web push** (not approved). It needs its own plan and ADR after the M4a trial.
