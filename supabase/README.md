# Database guide (Supabase)

How to run the database locally, write migrations and test them. Read this before adding a table. The rules are in [ADR 0003](../docs/adr/0003-household-sharing.md). Patterns: one flat household level, RLS on every table, tests first.

## Run it locally

Needs Docker Desktop, running. The Supabase CLI is a pinned dev dependency (`npx supabase …`).

| Task                                        | Command               |
| ------------------------------------------- | --------------------- |
| Start the stack                             | `npm run db:start`    |
| Stop it                                     | `npm run db:stop`     |
| URLs and local keys                         | `npx supabase status` |
| Rebuild from migrations + seed (wipes data) | `npm run db:reset`    |
| Run the database tests                      | `npm run db:test`     |

- **Ports are 553xx**, not Supabase's default 543xx, so TapTracker runs alongside other local Supabase projects. API: http://127.0.0.1:55321, Studio: http://127.0.0.1:55323, Mailpit (magic-link emails): http://127.0.0.1:55324.
- `seed.sql` creates a local user, **dev@example.com / local-dev-only**, with a few items and list entries. Local only, never pushed.
- The local keys that `supabase status` prints are public demo keys; they go in your own `.env.local`, never committed.

## Migrations

- Create one with `npx supabase migration new <snake_case_name>`. One change per migration.
- **Never edit a migration once it's merged to `main` or applied to the hosted project.** Write a new one.
- `auto_expose_new_tables = false`: a new table has no access until its migration grants it.
- Check locally with `npm run db:reset`, then `npm run db:test`.

## Hosted project

- Project `taptracker` on the Supabase Free plan (M1 task 2). Linked with `npx supabase login`, then `npx supabase link --project-ref <ref>` (the ref is in the dashboard URL; not secret).
- **Push with `--remote`:** `npx supabase db push --remote`. Without it, CLI 3.x targets the local stack and reports success while the hosted database stays empty. Check with `npx supabase migration list --remote`: every row needs both a local and a remote version.
- Push only migrations merged to `main`. `seed.sql` is never pushed (`db push` skips seeds), so `dev@example.com` exists only locally.
- Sign-in emails: paste `supabase/templates/sign-in-code.html` into **Authentication → Emails** for both Confirm signup and Magic Link (subject "Your TapTracker code"), and keep Email OTP length at 6 (ADR 0004).
- The built-in email sender only delivers to members of the Supabase team and allows a few emails an hour. Fine for one person; other household members need a custom SMTP provider first.
- **Custom SMTP for invited members (ADR 0010):** a new Gmail account just for TapTracker. Turn on its 2-Step Verification, create an app password, then in **Authentication → Emails → SMTP Settings** set host `smtp.gmail.com`, port `465`, username and sender email = that Gmail address, sender name `TapTracker`, password = the app password. The app password lives only in Supabase and your password manager. Supabase then limits sign-in emails to 30 an hour (Authentication → Rate Limits).
- Its URL and publishable key live in Vercel's environment settings and your password manager, never in the repo. The secret key is not used.
- **Reminder job key (ADR 0009):** the job's key lives in Vercel and your password manager. The database keeps only its SHA-256 hash, as the Vault secret `reminder_job_key_hash`, which you add in the dashboard's SQL editor, never in a migration. Without it, the job's functions refuse every key. To replace the key, update both.

## Table template (household data)

```sql
-- What it holds and why (milestone; ADR).
-- Personal data: <what, or "none">.
create table public.<things> (
  id           uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  -- … columns …
  -- An item reference stays in the row's own household:
  item_id      uuid,
  created_at   timestamptz not null default now(),
  constraint <things>_item_fkey foreign key (household_id, item_id)
    references public.items (household_id, id) on delete cascade
);

create index <things>_household_id_idx on public.<things> (household_id);

alter table public.<things> enable row level security;
revoke all on public.<things> from anon, authenticated, service_role;
```

## Access template

Every policy asks the one helper, never `household_members` directly, wrapped in `(select …)` so it runs once per query.

```sql
-- Members write directly (items, list_entries):
grant select, delete on public.<things> to authenticated;
grant insert (household_id, <columns>) on public.<things> to authenticated;
grant update (<columns, never household_id>) on public.<things> to authenticated;

create policy <things>_household_access on public.<things>
  for all to authenticated
  using (household_id in (select private.user_household_ids()))
  with check (household_id in (select private.user_household_ids()));

-- Or read-only, written by a function (households, household_members, restock_events):
grant select on public.<things> to authenticated;
create policy <things>_select on public.<things>
  for select to authenticated
  using (household_id in (select private.user_household_ids()));
```

- Column grants are the second lock: leaving `household_id` out of `update` means no row can be moved to another household, whatever the policy says.
- Columns only a function may set (like `list_entries.checked_off_at`) get no insert or update grant.

## Functions

- Helpers go in `private`. Functions the app calls go in `public`, with `security definer`, `set search_path = ''` and schema-qualified names.
- Check the caller's household inside the function, first.
- `revoke execute … from public, anon, service_role;` then `grant execute … to authenticated;`.
- The functions `anon` may call are `add_from_token` and `add_tag_from_token`, for Shortcuts' access keys (ADR 0005, ADR 0006), `reminder_households`, `claim_reminder` and `finish_reminder`, for the reminder job's key (ADR 0009), and `claim_added_notifications`, which uses the same key (ADR 0011). `010-structure.sql` fails if any other function is open to `anon`.
- **Hosted exception (decided 2026-12-02):** the hosted project also has `public.rls_auto_enable()`, from Supabase's dashboard option that turns on RLS for new tables. It isn't in any migration or the local stack, so `010-structure.sql` can't see it. `anon` can execute it there, and it's left as it is for now. Ask before changing it.

## Households, invites and members (ADR 0010)

- **Only functions change who's in a household.** `household_members` stays read-only; the sign-up trigger, `accept_household_invite`, `remove_household_member` and `leave_household` write it.
- `household_invites` stores each code's SHA-256 hash only. `create_household_invite()` returns the code once; any member can `revoke_household_invite(id)` an unused one. Invites last 7 days, a household can have 10 open at once, and ones that ended over 30 days ago are forgotten when a new one is made.
- `household_invite_preview(code)` is what the join page shows before anyone taps Join: the household's name, the inviter's email and whether the caller can join (`ok`, `member`, `used`, `revoked`, `expired`, `shared`, `not_empty`).
- `accept_household_invite(code)` joins as a member and deletes the caller's own household, only if they're its only member and it has no items or list entries (otherwise `55000`, and nothing changes).
- `household_members_list()` returns emails from `auth.users`, for the caller's own household only.
- Whoever joins, leaves or is removed takes their own access keys and reminder devices with them (`private.move_personal_settings`), so these never keep pointing at a household they left. Leaving or being removed gives them a new empty household (`private.create_household_for`), as at sign-up.

## "Added to your list" notifications (ADR 0011)

- A trigger on `list_entries` queues every new open entry in `added_notifications`, however it was added. Undoing a check-off is an update, so it's never queued; an entry removed before sending leaves the queue with it.
- `claim_added_notifications(job_key)` claims entries queued over about 45 seconds ago, once (even if nobody is told), and returns for each device the names to send: other members' usable devices with `notify_added` on, never the device of whoever added the entry. Queue rows over a day old are deleted, unsent.
- `push_subscriptions.notify_added` is per device, on by default, changed only by its owner through `set_push_notify_added`. A device that moves to another person starts with it on.

## Tests

- pgTAP files in `supabase/tests/database/`, named `NNN-<topic>.sql`, run in alphabetical order, each wrapped in `begin; … rollback;`.
- `001-helpers.sql` defines `tests.authenticate_as('a_owner')`, `tests.as_anon()`, `tests.household_of('a_owner')` and `tests.seed_two_households()` (households A and B). Call `reset role;` before switching user.
- Seed as `postgres`, assert as a signed-in user. **Never assert access as `postgres`**: it bypasses RLS. Exception: key tests insert as `postgres` on purpose, to prove the database itself refuses a cross-household row.
- As household A, B's rows are invisible, so a query that looks them up returns nothing. Capture B's ids as `postgres` first (`set_config('tests.x', …, true)`) when a test needs to aim at them.
- `010-structure.sql` fails if any table in `public` has RLS off or gives `anon` any access, so it covers new tables automatically.
- Every new household table gets its cross-household test, written before the table.
