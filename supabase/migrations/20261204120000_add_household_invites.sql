-- Household invites and members (M4c task 2; ADR 0010).
--   - household_invites: one-time codes to join a household, valid for 7 days. Only the code's
--     SHA-256 hash is stored. Members read their household's invites, never the hash; every
--     change goes through the functions below.
--   - Joining deletes the person's own household, but only if they're its only member and it has
--     no items or list entries. Their access keys and reminder devices move with them.
--   - Members list each other's email addresses. The owner removes members; members leave. Anyone
--     who leaves or is removed gets a new empty household, as at sign-up, and their access keys
--     and reminder devices move with them, so they never reach the household they left.
-- "The caller's household" is their first one, oldest first, as on the list page.
-- Personal data: who made and used each invite, and when (user ids, times); members' email
-- addresses, shown only to the other members of their household.

create table public.household_invites (
  id           uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  -- Hex SHA-256 of the code. The code itself is shown once, in the link, and never stored.
  code_hash    text not null unique check (code_hash ~ '^[0-9a-f]{64}$'),
  created_by   uuid references auth.users (id) on delete set null,
  created_at   timestamptz not null default now(),
  expires_at   timestamptz not null default now() + interval '7 days',
  used_at      timestamptz,
  used_by      uuid references auth.users (id) on delete set null,
  revoked_at   timestamptz
);

create index household_invites_household_id_idx on public.household_invites (household_id);

alter table public.household_invites enable row level security;
revoke all on public.household_invites from anon, authenticated, service_role;

grant select (id, household_id, created_by, created_at, expires_at, used_at, used_by, revoked_at)
  on public.household_invites to authenticated;

create policy household_invites_select on public.household_invites
  for select to authenticated
  using (household_id in (select private.user_household_ids()));

-- Helpers ---------------------------------------------------------------------------------

-- The caller's household: their first one, oldest first. Null if they have none.
create function private.caller_household() returns uuid
language sql stable security definer set search_path = '' as $$
  select hm.household_id
  from public.household_members hm
  join public.households h on h.id = hm.household_id
  where hm.user_id = (select auth.uid())
  order by h.created_at, h.id
  limit 1
$$;

create function private.invite_code_hash(code text) returns text
language sql immutable set search_path = '' as $$
  select encode(pg_catalog.sha256(pg_catalog.convert_to(code, 'UTF8')), 'hex')
$$;

-- A new empty household owned by `person`, as the sign-up trigger makes. Returns its id.
create function private.create_household_for(person uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  new_household uuid;
begin
  insert into public.households default values returning id into new_household;
  insert into public.household_members (household_id, user_id, role)
  values (new_household, person, 'owner');
  return new_household;
end $$;

-- Move a person's own access keys and reminder devices from one household to another.
create function private.move_personal_settings(person uuid, from_household uuid, to_household uuid)
returns void
language sql security definer set search_path = '' as $$
  update public.access_keys set household_id = to_household
  where user_id = person and household_id = from_household;
  update public.push_subscriptions set household_id = to_household
  where user_id = person and household_id = from_household;
$$;

-- Take `person` out of `household` (they must be a member, not its owner). If that leaves them
-- in no household, they get a new empty one. Their keys and devices go with them.
create function private.take_out_of_household(person uuid, household uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  next_household uuid;
begin
  delete from public.household_members hm
  where hm.household_id = household and hm.user_id = person;

  select hm.household_id into next_household
  from public.household_members hm
  join public.households h on h.id = hm.household_id
  where hm.user_id = person
  order by h.created_at, h.id
  limit 1;

  if next_household is null then
    next_household := private.create_household_for(person);
  end if;

  perform private.move_personal_settings(person, household, next_household);
end $$;

-- Why the caller can't join another household now, or null if they can: their households must
-- have no other member ('shared') and no items or list entries ('not_empty').
create function private.join_blocker(person uuid) returns text
language sql stable security definer set search_path = '' as $$
  select case
    when exists (
      select 1 from public.household_members mine
      join public.household_members other
        on other.household_id = mine.household_id and other.user_id <> person
      where mine.user_id = person
    ) then 'shared'
    when exists (
      select 1 from public.household_members mine
      where mine.user_id = person
        and (exists (select 1 from public.items i where i.household_id = mine.household_id)
             or exists (select 1 from public.list_entries le where le.household_id = mine.household_id))
    ) then 'not_empty'
  end
$$;

-- Invites ---------------------------------------------------------------------------------

-- Make an invite to the caller's household and return its code. This is the only time the code
-- exists outside the caller's copy. Also forgets the household's invites that ended over 30
-- days ago.
--   P0002: the caller has no household
--   P0001: the household already has 10 open invites
create function public.create_household_invite() returns text
language plpgsql security definer set search_path = '' as $$
declare
  household uuid := private.caller_household();
  code text;
begin
  if household is null then
    raise exception 'no household' using errcode = 'P0002';
  end if;

  delete from public.household_invites i
  where i.household_id = household
    and coalesce(i.used_at, i.revoked_at, i.expires_at) < now() - interval '30 days';

  if (select count(*) from public.household_invites i
      where i.household_id = household and i.used_at is null and i.revoked_at is null
        and i.expires_at > now()) >= 10 then
    raise exception 'too many open invites' using errcode = 'P0001';
  end if;

  -- 16 random bytes as base64url, without padding: 22 characters.
  code := translate(rtrim(encode(extensions.gen_random_bytes(16), 'base64'), '='), '+/', '-_');

  insert into public.household_invites (household_id, code_hash, created_by)
  values (household, private.invite_code_hash(code), (select auth.uid()));

  return code;
end $$;

-- Revoke an unused invite of one of the caller's households. A used or revoked one is left as it
-- is. Another household's invite is "not found" (P0002), whether or not it exists.
create function public.revoke_household_invite(invite uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform 1 from public.household_invites i
  where i.id = invite and i.household_id in (select private.user_household_ids());
  if not found then
    raise exception 'invite % not found', invite using errcode = 'P0002';
  end if;

  update public.household_invites i set revoked_at = now()
  where i.id = invite and i.used_at is null and i.revoked_at is null;
end $$;

-- What the join page shows before anyone taps Join: the household's name, the email of whoever
-- made the invite (null if they've since deleted their account), and the status:
--   member     the caller is already in that household
--   used, revoked, expired
--   shared     the caller's household has other members, so they can't join yet
--   not_empty  the caller's household has items or list entries, so they can't join yet
--   ok         they can join
-- No row for an unknown code.
create function public.household_invite_preview(code text)
returns table (household_name text, invited_by text, status text)
language sql stable security definer set search_path = '' as $$
  select h.name, u.email::text,
    case
      when i.household_id in (select private.user_household_ids()) then 'member'
      when i.used_at is not null then 'used'
      when i.revoked_at is not null then 'revoked'
      when i.expires_at <= now() then 'expired'
      else coalesce(private.join_blocker((select auth.uid())), 'ok')
    end
  from public.household_invites i
  join public.households h on h.id = i.household_id
  left join auth.users u on u.id = i.created_by
  where i.code_hash = private.invite_code_hash(coalesce(code, ''))
$$;

-- Join the household an invite is for, as a member, and return its id. The caller's own
-- household is deleted with it (it's empty), and their access keys and reminder devices move
-- with them. If the caller is already in that household, nothing changes.
--   P0002: unknown code
--   22023: the invite was used, revoked or has expired
--   55000: the caller's household has other members, items or list entries (nothing changes)
create function public.accept_household_invite(code text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  caller uuid := (select auth.uid());
  invite public.household_invites;
  blocker text;
  old_household uuid;
begin
  select * into invite from public.household_invites i
  where i.code_hash = private.invite_code_hash(coalesce(code, ''))
  for update;
  if not found then
    raise exception 'invite not found' using errcode = 'P0002';
  end if;

  if invite.household_id in (select private.user_household_ids()) then
    return invite.household_id;
  end if;

  if invite.used_at is not null or invite.revoked_at is not null or invite.expires_at <= now() then
    raise exception 'this invite was used, revoked or has expired' using errcode = '22023';
  end if;

  blocker := private.join_blocker(caller);
  if blocker = 'shared' then
    raise exception 'your household has other members' using errcode = '55000';
  elsif blocker = 'not_empty' then
    raise exception 'your list or items are not empty' using errcode = '55000';
  end if;

  insert into public.household_members (household_id, user_id, role)
  values (invite.household_id, caller, 'member');

  for old_household in
    select hm.household_id from public.household_members hm
    where hm.user_id = caller and hm.household_id <> invite.household_id
  loop
    perform private.move_personal_settings(caller, old_household, invite.household_id);
    delete from public.households h where h.id = old_household;
  end loop;

  update public.household_invites i set used_at = now(), used_by = caller
  where i.id = invite.id;

  return invite.household_id;
end $$;

-- Members ---------------------------------------------------------------------------------

-- The members of the caller's household, with their email addresses: the owner first, then in
-- the order they joined.
create function public.household_members_list()
returns table (user_id uuid, email text, role text, joined_at timestamptz, is_you boolean)
language sql stable security definer set search_path = '' as $$
  select hm.user_id, u.email::text, hm.role, hm.created_at, hm.user_id = (select auth.uid())
  from public.household_members hm
  join auth.users u on u.id = hm.user_id
  where hm.household_id = private.caller_household()
  order by hm.role = 'owner' desc, hm.created_at, hm.user_id
$$;

-- The owner removes a member from their household. The person gets a new empty household.
--   P0002: the person shares no household with the caller
--   42501: the caller isn't that household's owner
--   22023: that's the owner
create function public.remove_household_member(person uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  household uuid;
  caller_role text;
  person_role text;
begin
  select them.household_id, me.role, them.role into household, caller_role, person_role
  from public.household_members them
  join public.household_members me
    on me.household_id = them.household_id and me.user_id = (select auth.uid())
  where them.user_id = person
  order by me.role = 'owner' desc
  limit 1;

  if household is null then
    raise exception 'member % not found', person using errcode = 'P0002';
  elsif caller_role <> 'owner' then
    raise exception 'only the owner can remove members' using errcode = '42501';
  elsif person_role = 'owner' then
    raise exception 'the owner cannot be removed' using errcode = '22023';
  end if;

  perform private.take_out_of_household(person, household);
end $$;

-- The caller leaves the household they're a member of (not one they own). If that leaves them in
-- no household, they get a new empty one.
--   42501: the caller is in no household as a member (the owner can't leave)
create function public.leave_household() returns void
language plpgsql security definer set search_path = '' as $$
declare
  caller uuid := (select auth.uid());
  household uuid;
begin
  select hm.household_id into household
  from public.household_members hm
  join public.households h on h.id = hm.household_id
  where hm.user_id = caller and hm.role = 'member'
  order by h.created_at, h.id
  limit 1;
  if household is null then
    raise exception 'the owner cannot leave their household' using errcode = '42501';
  end if;

  perform private.take_out_of_household(caller, household);
end $$;

revoke execute on function private.caller_household() from public, anon, authenticated, service_role;
revoke execute on function private.invite_code_hash(text) from public, anon, authenticated, service_role;
revoke execute on function private.create_household_for(uuid) from public, anon, authenticated, service_role;
revoke execute on function private.move_personal_settings(uuid, uuid, uuid)
  from public, anon, authenticated, service_role;
revoke execute on function private.take_out_of_household(uuid, uuid)
  from public, anon, authenticated, service_role;
revoke execute on function private.join_blocker(uuid) from public, anon, authenticated, service_role;

revoke execute on function public.create_household_invite() from public, anon, service_role;
revoke execute on function public.revoke_household_invite(uuid) from public, anon, service_role;
revoke execute on function public.household_invite_preview(text) from public, anon, service_role;
revoke execute on function public.accept_household_invite(text) from public, anon, service_role;
revoke execute on function public.household_members_list() from public, anon, service_role;
revoke execute on function public.remove_household_member(uuid) from public, anon, service_role;
revoke execute on function public.leave_household() from public, anon, service_role;
grant execute on function public.create_household_invite() to authenticated;
grant execute on function public.revoke_household_invite(uuid) to authenticated;
grant execute on function public.household_invite_preview(text) to authenticated;
grant execute on function public.accept_household_invite(text) to authenticated;
grant execute on function public.household_members_list() to authenticated;
grant execute on function public.remove_household_member(uuid) to authenticated;
grant execute on function public.leave_household() to authenticated;
