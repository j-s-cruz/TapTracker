# TapTracker

Smart grocery list: tap an NFC sticker to add an item, and get a reminder before it runs out.

| Folder            | What                                             |
| ----------------- | ------------------------------------------------ |
| `apps/mobile`     | Native Expo app, deferred until later (ADR 0004) |
| `apps/web`        | Grocery list PWA, dashboard and Shortcuts API    |
| `packages/shared` | Shared types and logic (restock prediction)      |
| `supabase`        | Database migrations, RLS tests, edge functions   |
| `docs`            | Roadmap and decisions (ADRs)                     |

## Setup

Needs Node 26 (`.node-version`), Docker (for local Supabase), the Supabase CLI and gitleaks.

```bash
npm install          # all workspaces; also sets up the pre-commit secret scan
npm run db:start     # local Supabase
npm run dev:web      # dashboard on http://localhost:3000
npm run db:types     # regenerate TypeScript types after a migration
npm run dev:mobile   # Expo dev server
npm run check        # typecheck, lint, tests
```

The web app needs `apps/web/.env.local` with the two `NEXT_PUBLIC_SUPABASE_*` values from `.env.example`. Locally that's `http://127.0.0.1:55321` and the publishable key `npx supabase status` prints (a public local demo key). Sign in locally as `dev@example.com`: the code arrives in Mailpit at http://127.0.0.1:55324.

On the iPhone: deploy `apps/web` to Vercel, open it in Safari and use Share → Add to Home Screen. Sticker taps go through iOS Shortcuts (ADR 0004).
