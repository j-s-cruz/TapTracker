# ADR 0010: People join a household through a one-time invite link

Status: accepted · 2026-12-04

Replaces one line of [ADR 0003](0003-household-sharing.md): "inviting others is a later feature." ADR 0003's rules about households, members and RLS still apply, including that only owners manage members.

## Context

Every account gets its own household when it's created (ADR 0003), so nobody can share a list yet. The user wants other people in their household to share the list and get notified when items are added (ADR 0011).

Other people also need to receive sign-in codes. Supabase's built-in email service sends only to members of the project's Supabase team, about 2 an hour, so a custom SMTP service is needed. The user has no domain, and buying one would break the free-tiers rule. Resend sends only to the account owner without a verified domain. Brevo replaces free sender addresses such as Gmail and warns those emails may be rejected. Research: [web push and scheduling](../research/web-push-and-scheduling.md) covers push; the email sources are listed below.

## Decision

### Invites

- **An invite is a link, `https://taptracker.vercel.app/join/<code>`, that works once and expires after 7 days.** The code is random, and only its SHA-256 hash is stored, as with access keys (ADR 0005). Any member can create an invite or revoke an unused one. Members see their household's invites, never the codes after they're made.
- **Opening the link never joins anyone.** The page asks "Join <household>?", and joining happens only after the person taps **Join**, through a database function. A signed-out visitor signs in first and comes back to the page.
- **Joining moves the person into the household, as a member.** Their own household from sign-up is deleted, but only if they're its only member and it has no items or list entries. Otherwise joining is refused with a clear message, and nothing is changed. Merging households is a later feature.
- **One household per person.** The app already uses each person's first household; this keeps that true.

### Members

- **Members see each other's email addresses** on the Household page, through a database function that returns them only for the caller's own household.
- **The owner can remove a member, and members can leave.** Anyone who leaves or is removed gets a new empty household, as if they'd just signed up. The owner can't leave or be removed.
- Access keys and push subscriptions already stop working when their person isn't a member (ADR 0005, ADR 0009). Nothing extra is needed.

### Sign-in emails

- **A new Gmail account just for TapTracker sends sign-in codes**, through Supabase's custom SMTP settings: `smtp.gmail.com`, port 465, the Gmail address as username and sender, and a Google app password. App passwords need 2-Step Verification. The user sets this up; the app password never goes in the repo, a chat or a migration.
- Google calls app passwords not recommended, but supports them. If that changes, the fallback is a domain and Resend, which would cost money and need the user's decision.

## Consequences

- Each new household member can sign in and share the list.
- **The household's sign-in codes come from that Gmail address**, so members will see it.
- Supabase limits sign-in emails to 30 an hour by default once custom SMTP is set.
- Someone who already uses TapTracker on their own can't join a household until their own list is empty.
- A leaked invite link lets one person join, until it's used, revoked or expires. Members can see who joined and the owner can remove them.

Email sources: [Supabase custom SMTP](https://supabase.com/docs/guides/auth/auth-smtp), [Supabase rate limits](https://supabase.com/docs/guides/auth/rate-limits), [Resend domains](https://resend.com/docs/dashboard/domains/introduction), [Resend's testing restriction](https://resend.com/docs/knowledge-base/403-error-resend-dev-domain.md), [Brevo sender requirements](https://help.brevo.com/hc/en-us/articles/14925263522578), [Google: send email from an app](https://support.google.com/a/answer/176600) and [Google app passwords](https://support.google.com/accounts/answer/185833).
