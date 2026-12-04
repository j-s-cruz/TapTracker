# CLAUDE.md — TapTracker

Smart grocery list: add items by typing or by tapping an NFC sticker, check them off in the store, get a reminder before they run out. First client is the web app installed as a PWA on an iPhone, with iOS Shortcuts handling sticker taps (ADR 0004); the native Expo app comes later. Solo project, built "lite": the guardrails from a previous, larger project that pay off on day one, without the team process.

Vocabulary: a sticker **tap** adds an item to the list; a **check-off** means it was bought and is what predictions learn from.

## Current stage: M4, reminders

M1 (the list) is live at https://taptracker.vercel.app and tested on the iPhone. M2 is live too and its Siri shortcut is tested on the iPhone, but real stickers haven't been written or tested yet (roadmap, M2 task 6). M3 (predictions) is live and tested on the iPhone (2026-12-01). It has no starting estimates: predictions use only check-offs, and the Household page hides the number of people (ADR 0007). For M4, follow the roadmap's M4 tasks, ADR 0008 and ADR 0009 (web push comes before the two-week trial).

Build in the order of `docs/roadmap.md`.

- Free tiers only (Supabase, Vercel, EAS, Expo push). Don't sign up for or configure paid services.
- Don't add dependencies beyond what the current task needs.

## How we work

- Work on a short-lived branch per task (e.g. `m1-nfc-read`); merging it yourself is fine. Don't commit straight to `main`.
- Plan before multi-file changes and wait for approval of the plan.
- Tests first for logic (`packages/shared`) and for every table's RLS. Never edit a test to make it pass.
- Never read, create or modify `.env` files with real values. `.env.example` holds variable names only.
- Before saying a task is done, run `npm run check` (typecheck, lint, tests) from the root and show the output.

## Stack

- npm workspaces monorepo, TypeScript strict, no `any` (lint enforces it).
- `apps/web`: Next.js, Tailwind. The grocery list (PWA, mobile-first), the desktop dashboard, and the token API for Shortcuts (`src/app/api/`). Read `apps/web/AGENTS.md` before writing Next.js code.
- `apps/mobile`: Expo, deferred (ADR 0004). Don't build features here until the roadmap says so. Read `apps/mobile/AGENTS.md` before touching Expo APIs.
- `packages/shared`: types and pure logic both apps use (prediction, tag parsing). Ships TypeScript source; no React, no platform APIs. Apps import from `@taptracker/shared` only, never its internal paths.
- `supabase/`: Postgres, Auth, Edge Functions, `pg_cron`. Schema changes only through migrations in `supabase/migrations/`.
- Prefer plain functions and plain objects over classes. Tests sit next to the code they test.

## Structure

```
apps/mobile/src/app/       routes only, kept thin
apps/mobile/src/features/  one folder per area (list, tags, notifications)
apps/web/src/app/          routes only, kept thin
apps/web/src/features/     one folder per area
packages/shared/src/       shared logic, exported through src/index.ts
supabase/                  migrations, RLS tests, edge functions
docs/                      roadmap.md, adr/, research/
```

## Read before you build

- NFC stickers, what a tap does, tag URLs: ADR 0001
- predictions, check-offs, starting estimates, household settings: ADR 0007, then ADR 0002 for the parts that still apply; research in `docs/research/canadian-grocery-data.md`
- households, members, tables, RLS: ADR 0003; invites, members and sign-in emails: ADR 0010
- reminders and notifications: ADR 0008, ADR 0009, ADR 0011
- PWA, Shortcuts, token API, reminders, hosting: ADR 0004
- access keys, the token API, sticker taps: ADR 0005, ADR 0006

Don't quietly undo an accepted ADR: write a new one that replaces it.

## Non-negotiable rule

One household never sees another household's data. Every table carries `household_id` with row-level security, and each new table ships with a test proving a member of household A can't read or write household B's rows.

## Lessons

Add one line here whenever an agent makes a mistake we don't want repeated.

- The Next.js dev server on Windows can miss edits to `globals.css` (new theme tokens silently missing, e.g. white-on-white buttons). If styles look stale, restart the dev server before debugging the CSS.
- Don't delete branches, even merged ones, unless the user says so.
- Supabase CLI 3.x: `db push` and `migration list` target the local stack by default. Use `--remote` for the hosted project, and confirm with `migration list --remote` before saying migrations are live.
- In the in-app browser with its pane hidden, pages stay on their Suspense fallback (React reveals streamed content on an animation frame, which a hidden pane never paints). Take a screenshot to force frames before debugging. A fresh git worktree also needs its own `npm ci`, or imports resolve to the main checkout's packages.
- With Cache Components, leaving a page hides it but keeps its React state, so old form choices and messages can come back later, even after someone else signs in. For saved settings, keep only unsaved changes in state, reset them and any messages in a `useLayoutEffect` cleanup, and test by leaving the page and coming back (see `settings-form.tsx`).
