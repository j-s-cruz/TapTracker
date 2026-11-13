# ADR 0001: A sticker tap adds its item to the list; stickers hold only a URL with an opaque ID

Status: accepted · 2026-11-12

## Context

A sticker sits where an item lives (the milk shelf, the coffee jar). Tapping it should say "we need this", with as little friction as possible, on the iPhone the project is built on first. Stickers must be cheap to reassign (the milk sticker might later mean oat milk) and must keep working when the native app arrives (ADR 0004).

## Decision

- **Meaning of a tap:** add the sticker's item to the grocery list. A tap never marks anything as bought; checking an item off the list does (ADR 0002).
  - Already on the list: no duplicate entry; the reply says "Milk is already on your list".
  - Every tap is recorded with its time (`tag_taps`), as a "ran out" signal for predictions.
- **Stickers:** NTAG215 (NTAG213 also works). Each holds one NDEF URI record, `https://<domain>/t/<tagId>`, where `tagId` is random and unguessable (12+ base62 characters), never an item name.
- **Mapping:** the `tags` table maps `tagId` → item and household. Reassigning a sticker is a database update; the sticker is never rewritten.
- **How a tap reaches us, by stage:**
  1. **Now (iPhone, free): iOS Shortcuts.** A personal NFC automation per sticker runs the "TapTracker Add" shortcut with that sticker's `tagId`, which calls the token API (ADR 0004). Shortcuts recognizes a sticker by its hardware ID, not by the URL written on it, so the URL is for stages 2 and 3.
  2. **Any phone, no setup: the URL itself.** Background tag reading (iPhone XS+, Android) offers to open `https://<domain>/t/<tagId>`; that page adds the item for a signed-in household member.
  3. **Later: native app.** The Expo app claims `https://<domain>/t/*` through Universal Links / App Links and adds the item without opening a browser.
- The custom scheme `taptracker://` is for development only; stickers never use it, because it doesn't trigger background reading on iOS.
- Stickers aren't locked, so they can be rewritten if the URL format ever changes.

## Consequences

- Needs a stable domain before stickers are written. A free `<name>.vercel.app` domain works for stages 1 and 2; moving to a custom domain later means rewriting stickers, so decide before writing many. Decided 2026-11-13: `taptracker.vercel.app` (the Vercel project name; renaming the project would change it).
- Shortcuts setup is one automation per sticker, about 30 seconds each, done by hand on each phone.
- Tag parsing (`/t/<tagId>` → ID) lives in `packages/shared` so every client agrees.
- A copied tag URL or `tagId` alone can't add items: every path requires a signed-in member or a valid personal access token of the tag's household.
