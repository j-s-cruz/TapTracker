# ADR 0011: Other household members get a push notification when something is added

Status: accepted · 2026-12-04

Adds to [ADR 0009](0009-web-push-reminders.md) (web push) and replaces its rule that notifications never name items, for this kind of notification only. Also replaces the roadmap's plan to text household members by SMS.

## Context

With household invites (ADR 0010), several people share one list. The user wants the others to know when something is added, including by Siri or a sticker. They first asked about SMS, but SMS costs money per message and needs each person's phone number and consent, which breaks the free-tiers rule. Web push to the installed app (ADR 0009) is free and already works.

## Decision

- **When an item is added to the list, every other member gets a push notification** on each device where they turned reminders on, unless they turned this off on that device. The person who added it gets none, on any device.
- **It names the item**, at the user's request: "Milk was added to your list." Adds within about a minute are grouped: "Milk and Eggs were added…", or "Milk, Eggs and 3 more were added…". One-offs are named by their text. Tapping it opens the list. **The names show on the Lock Screen**, unlike morning reminders, which stay generic.
- **Every way of adding counts:** typing, Running low, Siri, a sticker and a sticker link. Undoing a check-off doesn't count. Nothing is sent for an entry removed before it was sent.
- **How it's sent:** a database trigger queues each new open list entry. Shortly after an add, the server waits about a minute, then calls a job-key function (as in ADR 0009) that claims queued entries older than about 45 seconds and returns, for each recipient device, the names to send. Claiming marks them, so nothing is sent twice. The hourly reminder job also sends anything left over. Push addresses stay on the server.
- **A setting per device:** "Also tell me when items are added", on the Running low page's reminder card, on by default when reminders are turned on.
- **No SMS.** It stays out unless the free-tiers rule changes.

## Consequences

- Members know about new items within a minute or two, without opening the app.
- Item names are visible to anyone who sees a member's Lock Screen.
- A burst of adds is grouped, but steady adding over several minutes can still send several notifications.
- `anon` may execute one more job-key function, so `010-structure.sql`'s list changes.
- Waiting a minute after an add uses a little more of Vercel's free function time. If that's a problem, the hourly job's catch-up alone still sends them, later.
