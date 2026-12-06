# TapTracker

Smart grocery list: add items by typing or by tapping an NFC sticker, check them off in the store, and get a reminder before they run out.

**Live at https://taptracker.vercel.app**, installed as a web app on the iPhone (Safari → Share → Add to Home Screen).

## Status

| Milestone                            | State                                                                                       |
| ------------------------------------ | ------------------------------------------------------------------------------------------- |
| M1 · The list                        | Live, tested on the iPhone                                                                  |
| M2 · Tap to add (Siri, NFC stickers) | Live, tested on the iPhone with a real sticker                                              |
| M3 · Predictions                     | Live, tested on the iPhone. Learns from check-offs only (no starting estimates yet)         |
| M4 · Reminders                       | Built: Running low page, web push, household invites and "added to your list" notifications |
| Next                                 | A two-week trial of everyday use                                                            |

See [the roadmap](docs/roadmap.md) for each milestone's tasks and what comes after.

## What it does

- **List:** sign in with a 6-digit email code, add items (Recent and Frequent first, one tap with Undo), check them off as you shop, undo within 24 hours.
- **Tap to add:** a sticker tap or "Hey Siri, add to TapTracker" runs an iOS Shortcut that adds the item with a personal access key.
- **Predictions:** the Items page shows how often each item is bought and when it may run out, once it has enough check-offs.
- **Reminders:** a Running low page, an optional morning push notification, and a notification when someone in your household adds an item.
- **Households:** invite people with a link; one household never sees another's data (row-level security on every table).

## Repository

| Folder            | What                                                                                                              |
| ----------------- | ----------------------------------------------------------------------------------------------------------------- |
| `apps/web`        | Next.js app: the grocery list PWA, the Shortcuts API (`/api/list`) and the hourly reminder job (`/api/reminders`) |
| `apps/mobile`     | Native Expo app, deferred until later (ADR 0004)                                                                  |
| `packages/shared` | Shared logic with tests: restock prediction, the running-low rule, sticker tag IDs                                |
| `supabase`        | Database migrations, row-level security tests, local seed data                                                    |
| `docs`            | Roadmap, decisions (ADRs) and research notes                                                                      |

## Docs

- [Roadmap](docs/roadmap.md): milestones and what each one delivers.
- [Decisions (ADRs)](docs/adr): why things work the way they do (0001–0011). A later ADR can replace part of an earlier one; each says which.
- [Research](docs/research): Canadian grocery data for starting estimates, and web push and scheduling.
- [Database guide](supabase/README.md): running Supabase locally, writing migrations, testing row-level security, and setting up the hosted project.
- [CLAUDE.md](CLAUDE.md): working rules for this repo (branches, tests, secrets).

## Setup

You need:

- Node 26 (see `.node-version`).
- Docker Desktop, running, for the local Supabase stack.
- [gitleaks](https://github.com/gitleaks/gitleaks#installing), for the pre-commit secret scan. Without it, commits are blocked on purpose.

The Supabase CLI is a dev dependency, so run it with `npx supabase`.

```bash
npm install          # installs all workspaces and points git at the pre-commit hook
npm run db:start     # start local Supabase (stop it with db:stop)
npm run dev:web      # web app on http://localhost:3000
npm run check        # typecheck, lint and tests
```

Other commands:

| Command              | What it does                                                                |
| -------------------- | --------------------------------------------------------------------------- |
| `npm run db:reset`   | Rebuild the local database from migrations and seed data (wipes local data) |
| `npm run db:test`    | Run the database and row-level security tests                               |
| `npm run db:types`   | Regenerate TypeScript types after a migration                               |
| `npm run format`     | Format the repo with Prettier                                               |
| `npm run dev:mobile` | Expo dev server. Deferred, not needed yet                                   |

### Local environment

Create `apps/web/.env.local` using the names in [`.env.example`](.env.example). Only the two `NEXT_PUBLIC_SUPABASE_*` values are needed to run the app: run `npx supabase status` after `npm run db:start` to get them. The URL is `http://127.0.0.1:55321`, and the publishable key it prints is a public local demo key.

The local stack uses ports 553xx (not Supabase's default 543xx), so it can run next to another local Supabase project.

The push and reminder-job variables are optional locally. Without them, the reminder card says reminders aren't set up yet and the hourly job refuses to run.

Sign in locally as `dev@example.com`. The sign-in code arrives in Mailpit at http://127.0.0.1:55324.

Never commit `.env` files with real values. Production values live in Vercel, Supabase and your password manager. `.env.example` lists variable names only.

## Deploy

Merging to `main` deploys the web app. Database changes go to the hosted project separately, and only after they're merged.

1. **Web app (Vercel):** the project's root directory is `apps/web`. Set these environment variables in Vercel: `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `NEXT_PUBLIC_VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `CRON_SECRET` and `REMINDER_JOB_KEY`. `apps/web/vercel.json` runs `/api/reminders` every hour (ADR 0009).
2. **Database (Supabase):** `npx supabase db push --remote`, then check that every migration shows a remote version with `npx supabase migration list --remote`. Without `--remote`, both commands use the local stack. `seed.sql` is never pushed.
3. **Sign-in emails:** set the email templates and the SMTP account in the hosted project, as the [database guide](supabase/README.md#hosted-project) describes. Supabase's built-in sender only reaches members of your Supabase team.
4. **iPhone:** open the site in Safari, then choose Share → Add to Home Screen. For Siri and stickers, follow the steps on the app's Connect Shortcuts page (ADRs [0005](docs/adr/0005-shortcuts-access-keys.md) and [0006](docs/adr/0006-sticker-taps.md)).
