# TapTracker

Smart grocery list: add items by typing or by tapping an NFC sticker, check them off in the store, and get a reminder before they run out.

**Status:** live at https://taptracker.vercel.app. Built so far: the list (M1), sticker taps through iOS Shortcuts (M2), predictions (M3), and in-app running-low reminders (M4a). Still to do: writing the first stickers, and web push (M4b). See [the roadmap](docs/roadmap.md) for the plan.

| Folder            | What                                                  |
| ----------------- | ----------------------------------------------------- |
| `apps/web`        | Grocery list PWA, desktop dashboard and Shortcuts API |
| `apps/mobile`     | Native Expo app, deferred until later (ADR 0004)      |
| `packages/shared` | Shared types and logic (restock prediction)           |
| `supabase`        | Database migrations, RLS tests, edge functions        |
| `docs`            | Roadmap and decisions (ADRs)                          |

## Docs

- [Roadmap](docs/roadmap.md): milestones and what each one delivers.
- [Decisions (ADRs)](docs/adr): why things work the way they do.
- [Database guide](supabase/README.md): running Supabase locally, writing migrations, and testing row-level security.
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
| `npm run db:test`    | Run the database and RLS tests                                              |
| `npm run db:types`   | Regenerate TypeScript types after a migration                               |
| `npm run format`     | Format the repo with Prettier                                               |
| `npm run dev:mobile` | Expo dev server. Deferred, not needed yet                                   |

### Local environment

Create `apps/web/.env.local` with the two `NEXT_PUBLIC_SUPABASE_*` names from `.env.example`. Run `npx supabase status` after `npm run db:start` to get the local values. The URL is `http://127.0.0.1:55321`. The publishable key it prints is a public local demo key.

Sign in locally with `dev@example.com`. The sign-in code arrives in Mailpit at http://127.0.0.1:55324.

Never commit `.env` files with real values. Production values live in Vercel and your password manager. `.env.example` lists variable names only.

## Deploy

1. Deploy `apps/web` to Vercel.
2. On the iPhone, open the site in Safari, then choose Share → Add to Home Screen.
3. Sticker taps go through iOS Shortcuts. See ADRs [0004](docs/adr/0004-pwa-and-shortcuts-first.md), [0005](docs/adr/0005-shortcuts-access-keys.md) and [0006](docs/adr/0006-sticker-taps.md).
