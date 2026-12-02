-- Web push reminders (M4b task 2; ADR 0009).
--   - push_subscriptions: a device where a person turned reminders on, in their household, tied to
--     the sign-in session they used. Members see only whether their own are on, never the push
--     address or keys. Changes go through the functions below.
--   - reminder_runs: one row per household per local day, claimed by the reminder job before it
--     sends anything, so nothing is sent twice. Kept for 30 days.
--   - The job calls three functions as `anon` with its own job key, checked against a hash that
--     the project owner keeps in Vault (secret name reminder_job_key_hash). No hash, no access.
-- Personal data: which person turned reminders on, on which device's push address, and when the
-- household was last reminded.

create table public.push_subscriptions (
  id           uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  user_id      uuid not null references auth.users (id) on delete cascade,
  -- The Supabase Auth session that turned reminders on. Not a foreign key: auth.sessions belongs
  -- to Supabase Auth. Sending checks that it still exists.
  session_id   uuid not null,
  -- Only Apple's push service, so the job never sends requests anywhere else.
  endpoint     text not null unique check (
    length(endpoint) <= 2048
    and endpoint ~ '^https://[a-z0-9-]+(\.[a-z0-9-]+)*\.push\.apple\.com/[A-Za-z0-9_./:%~=+-]+$'
  ),
  -- The device's public key (65 bytes) and auth secret (16 bytes), base64url.
  p256dh       text not null check (p256dh ~ '^[A-Za-z0-9_-]{86,88}={0,2}$'),
  auth         text not null check (auth ~ '^[A-Za-z0-9_-]{21,24}={0,2}$'),
  created_at   timestamptz not null default now(),
  last_test_at timestamptz
);

create index push_subscriptions_household_id_idx on public.push_subscriptions (household_id);
create index push_subscriptions_user_id_idx on public.push_subscriptions (user_id);

alter table public.push_subscriptions enable row level security;
revoke all on public.push_subscriptions from anon, authenticated, service_role;

-- People see whether their own reminders are on, never the push address, keys or session.
grant select (id, household_id, user_id, created_at, last_test_at)
  on public.push_subscriptions to authenticated;

create policy push_subscriptions_select_own on public.push_subscriptions
  for select to authenticated
  using (user_id = (select auth.uid()));

create table public.reminder_runs (
  id           uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  -- The household's calendar day that this reminder is for.
  local_day    date not null,
  claimed_at   timestamptz not null default now(),
  finished_at  timestamptz,
  -- Null while the job is still working on it.
  outcome      text check (outcome in ('nothing', 'sent', 'failed')),
  sent         integer check (sent >= 0),
  failed       integer check (failed >= 0),
  constraint reminder_runs_household_day_key unique (household_id, local_day)
);

alter table public.reminder_runs enable row level security;
revoke all on public.reminder_runs from anon, authenticated, service_role;

-- Read-only for members, for "last checked". Only the job's functions write runs.
grant select on public.reminder_runs to authenticated;

create policy reminder_runs_select on public.reminder_runs
  for select to authenticated
  using (household_id in (select private.user_household_ids()));

-- Helpers ---------------------------------------------------------------------------------

-- The caller's session id, from their token; null if it has none.
create function private.current_session_id() returns uuid
language sql stable set search_path = '' as $$
  select nullif((select auth.jwt()) ->> 'session_id', '')::uuid
$$;

-- Whether a subscription may still be used: its session exists and hasn't expired, and its person
-- still belongs to its household.
create function private.push_subscription_usable(session uuid, household uuid, person uuid)
returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from auth.sessions s
    where s.id = session and s.user_id = person and (s.not_after is null or s.not_after > now())
  ) and exists (
    select 1 from public.household_members hm
    where hm.household_id = household and hm.user_id = person
  )
$$;

-- Refuse anything but the job key (28000). Only its SHA-256 hash is kept, in Vault.
create function private.check_job_key(key text) returns void
language plpgsql stable security definer set search_path = '' as $$
declare
  expected text;
begin
  select ds.decrypted_secret into expected
  from vault.decrypted_secrets ds
  where ds.name = 'reminder_job_key_hash';

  if expected is null or key is null
     or encode(pg_catalog.sha256(pg_catalog.convert_to(key, 'UTF8')), 'hex') <> expected then
    raise exception 'invalid job key' using errcode = '28000';
  end if;
end $$;

-- For signed-in people --------------------------------------------------------------------

-- Turn reminders on for this device, in the caller's first household (as on the list page), for
-- their current session. A device saved before by anyone moves to the caller: whoever turned
-- reminders on last gets them.
--   42501: no session in the token
--   P0002: the caller has no household
--   22023: not an Apple push address, or malformed keys
create function public.save_push_subscription(endpoint text, p256dh text, auth text) returns uuid
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_variable
declare
  caller uuid := (select auth.uid());
  session uuid := private.current_session_id();
  household uuid;
  saved uuid;
begin
  if session is null then
    raise exception 'no sign-in session' using errcode = '42501';
  end if;

  select h.id into household
  from public.households h
  where h.id in (select private.user_household_ids())
  order by h.created_at
  limit 1;
  if household is null then
    raise exception 'no household' using errcode = 'P0002';
  end if;

  if endpoint is null or length(endpoint) > 2048
     or endpoint !~ '^https://[a-z0-9-]+(\.[a-z0-9-]+)*\.push\.apple\.com/[A-Za-z0-9_./:%~=+-]+$'
     or p256dh is null or p256dh !~ '^[A-Za-z0-9_-]{86,88}={0,2}$'
     or auth is null or auth !~ '^[A-Za-z0-9_-]{21,24}={0,2}$' then
    raise exception 'not an Apple push subscription' using errcode = '22023';
  end if;

  insert into public.push_subscriptions as p (household_id, user_id, session_id, endpoint, p256dh, auth)
  values (household, caller, session, endpoint, p256dh, auth)
  on conflict on constraint push_subscriptions_endpoint_key do update
    set household_id = excluded.household_id, user_id = excluded.user_id,
        session_id = excluded.session_id, p256dh = excluded.p256dh, auth = excluded.auth,
        created_at = now(), last_test_at = null
  returning p.id into saved;

  return saved;
end $$;

-- Turn reminders off for one of the caller's own devices. Anyone else's is left alone, quietly.
create function public.delete_push_subscription(endpoint text) returns void
language sql security definer set search_path = '' as $$
  delete from public.push_subscriptions p
  where p.endpoint = delete_push_subscription.endpoint and p.user_id = (select auth.uid())
$$;

-- On sign-out: turn reminders off for every device the caller saved in this session.
create function public.delete_session_push_subscriptions() returns void
language sql security definer set search_path = '' as $$
  delete from public.push_subscriptions p
  where p.user_id = (select auth.uid()) and p.session_id = private.current_session_id()
$$;

-- A test notification: the caller's own usable devices, at most once a minute.
--   P0001: tested less than a minute ago
create function public.claim_push_test()
returns table (endpoint text, p256dh text, auth text)
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_column
begin
  if exists (
    select 1 from public.push_subscriptions p
    where p.user_id = (select auth.uid()) and p.last_test_at > now() - interval '1 minute'
  ) then
    raise exception 'wait a minute between tests' using errcode = 'P0001';
  end if;

  return query
  update public.push_subscriptions p set last_test_at = now()
  where p.user_id = (select auth.uid())
    and private.push_subscription_usable(p.session_id, p.household_id, p.user_id)
  returning p.endpoint, p.p256dh, p.auth;
end $$;

-- For the reminder job (anon with the job key) -----------------------------------------------

-- Households with at least one usable subscription and a saved time zone, as one JSON value:
-- [{ "household_id": …, "time_zone": "America/Toronto" }]
create function public.reminder_households(key text) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  perform private.check_job_key(key);

  return (
    select coalesce(jsonb_agg(
      jsonb_build_object('household_id', h.id, 'time_zone', h.time_zone) order by h.id), '[]')
    from public.households h
    where h.time_zone is not null
      and exists (
        select 1 from public.push_subscriptions p
        where p.household_id = h.id
          and private.push_subscription_usable(p.session_id, p.household_id, p.user_id)
      )
  );
end $$;

-- Claim one household's local day, once. Returns null if it was already claimed; otherwise only
-- what that household's reminder needs, as one JSON value:
--   { "run_id", "time_zone",
--     "items": [{ "item_id", "name", "recent_purchases" }]   not hidden, bought at least twice
--     "open_entries": [{ "item_id", "text" }]                what's on the list now
--     "subscriptions": [{ "id", "endpoint", "p256dh", "auth" }] usable devices }
-- Also removes runs older than 30 days.
--   22023: the day isn't within a day of today in UTC
--   P0002: no such household, or it has no time zone
create function public.claim_reminder(key text, household uuid, day date) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  today date := (now() at time zone 'UTC')::date;
  zone text;
  run uuid;
begin
  perform private.check_job_key(key);

  if day is null or day < today - 1 or day > today + 1 then
    raise exception 'that day is not today' using errcode = '22023';
  end if;

  select h.time_zone into zone from public.households h where h.id = household;
  if zone is null then
    raise exception 'household % has no time zone', household using errcode = 'P0002';
  end if;

  delete from public.reminder_runs r where r.local_day < today - 30;

  insert into public.reminder_runs (household_id, local_day) values (household, day)
  on conflict on constraint reminder_runs_household_day_key do nothing
  returning id into run;
  if run is null then
    return null;
  end if;

  -- This runs as the function's owner, so RLS doesn't apply: everything below is limited to the
  -- claimed household.
  return jsonb_build_object(
    'run_id', run,
    'time_zone', zone,
    'items', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'item_id', p.item_id, 'name', p.name, 'recent_purchases', p.recent_purchases
      ) order by p.item_id), '[]')
      from public.item_purchase_history p
      join public.items i on i.household_id = p.household_id and i.id = p.item_id
      where p.household_id = household and i.hidden_at is null
        and cardinality(p.recent_purchases) >= 2
    ),
    'open_entries', (
      select coalesce(jsonb_agg(jsonb_build_object('item_id', le.item_id, 'text', le.text)
        order by le.id), '[]')
      from public.list_entries le
      where le.household_id = household and le.checked_off_at is null
    ),
    'subscriptions', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'id', s.id, 'endpoint', s.endpoint, 'p256dh', s.p256dh, 'auth', s.auth
      ) order by s.id), '[]')
      from public.push_subscriptions s
      where s.household_id = household
        and private.push_subscription_usable(s.session_id, s.household_id, s.user_id)
    )
  );
end $$;

-- Record a claimed run's result, once, and remove the devices Apple said are gone. Only devices of
-- the run's own household can be removed. An unknown or finished run changes nothing.
--   22023: unknown outcome, or a negative count
create function public.finish_reminder(
  key text, run uuid, outcome text, sent integer, failed integer, gone uuid[]
) returns void
language plpgsql security definer set search_path = '' as $$
declare
  household uuid;
begin
  perform private.check_job_key(key);

  if outcome is null or outcome not in ('nothing', 'sent', 'failed')
     or sent is null or sent < 0 or failed is null or failed < 0 then
    raise exception 'unknown outcome' using errcode = '22023';
  end if;

  update public.reminder_runs r
  set outcome = finish_reminder.outcome, sent = finish_reminder.sent,
      failed = finish_reminder.failed, finished_at = now()
  where r.id = run and r.finished_at is null
  returning r.household_id into household;
  if household is null then
    return;
  end if;

  delete from public.push_subscriptions p
  where p.household_id = household and p.id = any (coalesce(gone, '{}'));
end $$;

revoke execute on function private.current_session_id() from public, anon, service_role;
grant execute on function private.current_session_id() to authenticated;
revoke execute on function private.push_subscription_usable(uuid, uuid, uuid)
  from public, anon, authenticated, service_role;
revoke execute on function private.check_job_key(text) from public, anon, authenticated, service_role;

revoke execute on function public.save_push_subscription(text, text, text) from public, anon, service_role;
revoke execute on function public.delete_push_subscription(text) from public, anon, service_role;
revoke execute on function public.delete_session_push_subscriptions() from public, anon, service_role;
revoke execute on function public.claim_push_test() from public, anon, service_role;
grant execute on function public.save_push_subscription(text, text, text) to authenticated;
grant execute on function public.delete_push_subscription(text) to authenticated;
grant execute on function public.delete_session_push_subscriptions() to authenticated;
grant execute on function public.claim_push_test() to authenticated;

revoke execute on function public.reminder_households(text) from public, authenticated, service_role;
revoke execute on function public.claim_reminder(text, uuid, date) from public, authenticated, service_role;
revoke execute on function public.finish_reminder(text, uuid, text, integer, integer, uuid[])
  from public, authenticated, service_role;
grant execute on function public.reminder_households(text) to anon;
grant execute on function public.claim_reminder(text, uuid, date) to anon;
grant execute on function public.finish_reminder(text, uuid, text, integer, integer, uuid[]) to anon;
