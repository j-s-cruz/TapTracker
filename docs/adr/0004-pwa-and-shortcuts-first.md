# ADR 0004: The first client is a PWA plus iOS Shortcuts; the native app comes later

Status: accepted · 2026-11-12 · partly replaced by [ADR 0008](0008-in-app-reminders.md) (2026-12-01)

> **Replaced by ADR 0008:** `GET /api/running-low` and the daily Shortcuts reminder. Reminders are on a page in the app instead, and web push is still the later step. The original text is kept below.

## Context

The phone this is built on first is an iPhone, and development happens on Windows. Installing a native app with NFC on an iPhone needs the paid Apple Developer Program ($99/yr), even without publishing. We want the core loop (tap to add, see the list, check off, get reminded) working on that iPhone for free.

## Decision

- **The grocery list is the Next.js app, installed as a PWA.** Mobile-first layout, a web app manifest (`display: standalone`) and Apple web app metadata, so "Add to Home Screen" gives a full-screen app with its own icon. The same pages, wider, are the desktop dashboard.
- **Manual add is the main way in.** One "Add item…" box at the top of the list, autocompleting from the household's items, with free text for one-offs, optional quantity and note.
- **Sticker taps go through iOS Shortcuts** (ADR 0001): one "TapTracker Add" shortcut, plus one NFC automation per sticker set to run immediately.
- **Token API for Shortcuts.** Shortcuts can't use the web sign-in, so it sends a personal access token (called an access key since ADR 0005, which also sets how keys are checked):
  - `POST /api/list` with `{ tagId }` or `{ input }` (ADR 0005): add to the list (also used by Siri: "add eggs to TapTracker"). Replies with a one-line message for the shortcut's notification.
  - `GET /api/running-low`: items predicted to run out soon, for a daily Shortcuts reminder.
  - Tokens are generated on a "Connect Shortcuts" page, shown once, stored hashed, revocable.
- **Reminders, in two steps:** first a daily time-of-day Shortcuts automation that calls `GET /api/running-low` and shows a notification; later, web push for the installed PWA (iOS 16.4+).
- **Sign-in with a 6-digit email code, not a magic link.** An app added to the iPhone Home Screen keeps its own cookies, separate from Safari. An emailed link opens in Safari and would sign in Safari, not the app (and the PKCE link flow needs the same browser that asked). Typing a code works inside the installed app. Supabase sends the code with `signInWithOtp` and checks it with `verifyOtp`; the email template shows `{{ .Token }}` (`supabase/templates/sign-in-code.html`), and the hosted project needs the same template.
- **Hosting:** Vercel free tier for the web app and hosted Supabase free tier, because the iPhone (PWA install, push, Shortcuts) needs public HTTPS. Local Supabase stays the development setup.
- **Native app deferred.** `apps/mobile` (Expo) stays in the repo, unbuilt, until the developer account is worth paying for. It will reuse the same database, API and `packages/shared`.

## Consequences

- Everything built now (schema, RLS, prediction, token API, list UI) is needed by the native app too; nothing is throwaway.
- Each phone needs its Shortcuts set up by hand, so other household members either do the same or use the list without stickers until the native app exists.
- Daily reminders are less timely than real push until PWA web push lands.
