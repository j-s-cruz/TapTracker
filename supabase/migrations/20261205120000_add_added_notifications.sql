-- "Added to your list" notifications (M4c task 4; ADR 0011).
--   - added_notifications: a queue of new open list entries, filled by a trigger on every insert,
--     whatever added it (typing, Running low, Siri, a sticker). Undoing a check-off is an update,
--     so it's never queued. An entry removed before sending leaves the queue with it.
--   - push_subscriptions.notify_added: "Also tell me when items are added", per device, on by
--     default. Its owner reads it and changes it through set_push_notify_added.
--   - claim_added_notifications: the sender calls it as `anon` with the reminder job's key (ADR
--     0009). It claims entries queued over about 45 seconds ago, once, and returns for each device
--     to notify the names to send. Push addresses go only to the server that sends.
-- Personal data: who added each entry, kept up to a day (user ids, times).

create table public.added_notifications (
  id            uuid primary key default gen_random_uuid(),
  household_id  uuid not null references public.households (id) on delete cascade,
  list_entry_id uuid not null references public.list_entries (id) on delete cascade,
  -- Who added the entry: they aren't told about their own adds. Null tells everyone.
  created_by    uuid references auth.users (id) on delete set null,
  created_at    timestamptz not null default now(),
  -- Set once, by claim_added_notifications, whether or not anything was sent.
  claimed_at    timestamptz
);

create index added_notifications_household_id_idx on public.added_notifications (household_id);
create index added_notifications_list_entry_id_idx on public.added_notifications (list_entry_id);
create index added_notifications_queued_idx
  on public.added_notifications (created_at) where claimed_at is null;

alter table public.added_notifications enable row level security;
revoke all on public.added_notifications from anon, authenticated, service_role;

-- Read-only for members; only the trigger and the claim write it.
grant select on public.added_notifications to authenticated;

create policy added_notifications_select on public.added_notifications
  for select to authenticated
  using (household_id in (select private.user_household_ids()));

create function private.queue_added_notification() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.added_notifications (household_id, list_entry_id, created_by)
  values (new.household_id, new.id, new.created_by);
  return new;
end $$;

revoke execute on function private.queue_added_notification() from public, anon, authenticated, service_role;

create trigger list_entries_queue_added_notification
  after insert on public.list_entries
  for each row when (new.checked_off_at is null)
  execute function private.queue_added_notification();

-- The per-device setting ------------------------------------------------------------------

alter table public.push_subscriptions add column notify_added boolean not null default true;
grant select (notify_added) on public.push_subscriptions to authenticated;

-- Turn "added" notifications on or off for one of the caller's own devices. Anyone else's is
-- "not found" (P0002).
create function public.set_push_notify_added(subscription uuid, enabled boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  update public.push_subscriptions p set notify_added = coalesce(enabled, true)
  where p.id = subscription and p.user_id = (select auth.uid());
  if not found then
    raise exception 'device % not found', subscription using errcode = 'P0002';
  end if;
end $$;

revoke execute on function public.set_push_notify_added(uuid, boolean) from public, anon, service_role;
grant execute on function public.set_push_notify_added(uuid, boolean) to authenticated;

-- As in 20261202024700_add_push_reminders, except that a device moving to another person starts
-- with "added" notifications on, as when reminders are turned on; its own person keeps theirs.
create or replace function public.save_push_subscription(endpoint text, p256dh text, auth text) returns uuid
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
        created_at = now(), last_test_at = null,
        notify_added = case when p.user_id = excluded.user_id then p.notify_added else true end
  returning p.id into saved;

  return saved;
end $$;

-- For the sender (anon with the job key) --------------------------------------------------

-- Claim every entry queued between a day and about 45 seconds ago, once, and return what to send:
--   [{ "subscription_id", "endpoint", "p256dh", "auth", "names": ["Milk", "Candles"] }]
-- one per device: other members' usable devices with "added" on, never the device of whoever
-- added the entry. Names are the item's name, or a one-off's text, of entries still open, oldest
-- first. Entries claimed while nobody is told are never sent later. Also deletes queue rows over
-- a day old.
--   28000: wrong or missing key
create function public.claim_added_notifications(key text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  result jsonb;
begin
  perform private.check_job_key(key);

  delete from public.added_notifications q where q.created_at < now() - interval '1 day';

  with claimed as (
    update public.added_notifications q set claimed_at = now()
    where q.id in (
      select w.id from public.added_notifications w
      where w.claimed_at is null and w.created_at <= now() - interval '45 seconds'
      for update skip locked
    )
    returning q.household_id, q.list_entry_id, q.created_by, q.created_at
  ),
  entries as (
    select c.household_id, c.created_by, c.created_at, le.id,
           coalesce(i.name, le.text) as name
    from claimed c
    join public.list_entries le on le.id = c.list_entry_id and le.checked_off_at is null
    left join public.items i on i.household_id = le.household_id and i.id = le.item_id
  ),
  devices as (
    select s.id, s.endpoint, s.p256dh, s.auth,
           jsonb_agg(e.name order by e.created_at, e.id) as names
    from entries e
    join public.push_subscriptions s
      on s.household_id = e.household_id
     and s.notify_added
     and s.user_id is distinct from e.created_by
    where private.push_subscription_usable(s.session_id, s.household_id, s.user_id)
    group by s.id, s.endpoint, s.p256dh, s.auth
  )
  select coalesce(jsonb_agg(jsonb_build_object(
    'subscription_id', d.id, 'endpoint', d.endpoint, 'p256dh', d.p256dh, 'auth', d.auth,
    'names', d.names) order by d.id), '[]')
  into result
  from devices d;

  return result;
end $$;

revoke execute on function public.claim_added_notifications(text) from public, authenticated, service_role;
grant execute on function public.claim_added_notifications(text) to anon;
