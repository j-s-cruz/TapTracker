-- Access keys for iOS Shortcuts (M2 task 1; ADR 0005). Shortcuts can't use the web sign-in,
-- so it sends a personal access key; add_from_token checks it and adds to the key's own
-- household's list, which is all a key can do. Only the key's SHA-256 hash is stored.
-- Personal data: which user made each key and when it was last used (user ids, times).

create table public.access_keys (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null references auth.users (id) on delete cascade,
  household_id uuid not null references public.households (id) on delete cascade,
  name         text not null check (length(btrim(name)) between 1 and 50),
  -- Hex SHA-256 of the full key. The key itself is shown once and never stored.
  key_hash     text not null unique check (key_hash ~ '^[0-9a-f]{64}$'),
  -- The first 8 characters after "tt_", so the owner can tell keys apart.
  key_prefix   text not null check (length(key_prefix) = 8),
  created_at   timestamptz not null default now(),
  last_used_at timestamptz,
  revoked_at   timestamptz
);

create index access_keys_user_id_idx on public.access_keys (user_id);
create index access_keys_household_id_idx on public.access_keys (household_id);

alter table public.access_keys enable row level security;
revoke all on public.access_keys from anon, authenticated, service_role;

-- Owners read their own keys, never the hash. All writes go through the functions below.
grant select (id, user_id, household_id, name, key_prefix, created_at, last_used_at, revoked_at)
  on public.access_keys to authenticated;

create policy access_keys_select_own on public.access_keys
  for select to authenticated
  using (user_id = (select auth.uid()));

-- Make a key for the caller's first household (as on the list page) and return it. This is
-- the only time the full key exists outside the caller's copy.
create function public.create_access_key(key_name text) returns text
language plpgsql security definer set search_path = '' as $$
declare
  caller uuid := (select auth.uid());
  household uuid;
  clean_name text := btrim(coalesce(key_name, ''));
  new_key text;
begin
  if length(clean_name) not between 1 and 50 then
    raise exception 'key names are 1 to 50 characters' using errcode = '22023';
  end if;

  select h.id into household
  from public.households h
  where h.id in (select private.user_household_ids())
  order by h.created_at
  limit 1;

  if household is null then
    raise exception 'no household' using errcode = 'P0002';
  end if;

  -- 32 random bytes as base64url, without padding: 43 characters.
  new_key := 'tt_' || translate(
    rtrim(encode(extensions.gen_random_bytes(32), 'base64'), '='), '+/', '-_');

  insert into public.access_keys (user_id, household_id, name, key_hash, key_prefix)
  values (caller, household, clean_name, private.access_key_hash(new_key), substr(new_key, 4, 8));

  return new_key;
end $$;

-- The hash stored for a key. Plain SHA-256: keys are 256 random bits, so a slow hash adds nothing.
create function private.access_key_hash(key text) returns text
language sql immutable set search_path = '' as $$
  select encode(pg_catalog.sha256(pg_catalog.convert_to(key, 'UTF8')), 'hex')
$$;

-- Revoke one of your own keys, for good. Someone else's key is "not found" (P0002).
-- Revoking an already revoked key does nothing.
create function public.revoke_access_key(key_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform 1 from public.access_keys k
  where k.id = key_id and k.user_id = (select auth.uid());
  if not found then
    raise exception 'access key % not found', key_id using errcode = 'P0002';
  end if;

  update public.access_keys set revoked_at = now()
  where id = key_id and revoked_at is null;
end $$;

-- The key's owner and household, if the key is valid: it exists, isn't revoked, and its owner
-- is still a member of its household. Marks the key as used. Otherwise fails with 28000.
-- M2b's sticker function reuses this.
create function private.access_key_household(key text, out user_id uuid, out household_id uuid)
language plpgsql security definer set search_path = '' as $$
begin
  update public.access_keys k set last_used_at = now()
  where k.key_hash = private.access_key_hash(coalesce(key, ''))
    and k.revoked_at is null
    and exists (
      select 1 from public.household_members hm
      where hm.household_id = k.household_id and hm.user_id = k.user_id
    )
  returning k.user_id, k.household_id into user_id, household_id;

  if not found then
    raise exception 'invalid or revoked access key' using errcode = '28000';
  end if;
end $$;

-- Put a tracked item on a household's list, unless it's already there. Returns the message for
-- the person. Clears hidden_at, as adding from the Add screen does. M2b's stickers reuse this.
create function private.add_item_to_list(
  household uuid, item uuid, added_by uuid, entry_source text
) returns text
language plpgsql security definer set search_path = '' as $$
declare
  item_name text;
  added uuid;
begin
  select i.name into item_name from public.items i
  where i.household_id = household and i.id = item;

  insert into public.list_entries (household_id, item_id, source, created_by)
  values (household, item, entry_source, added_by)
  on conflict (item_id) where checked_off_at is null and item_id is not null do nothing
  returning id into added;

  if added is null then
    return item_name || ' is already on your list';
  end if;

  update public.items set hidden_at = null where id = item and hidden_at is not null;
  return 'Added ' || item_name || ' to your list';
end $$;

-- What Shortcuts calls (ADR 0005), as `anon` with the key: add `input` to the key's household's
-- list. A name the household already tracks (ignoring case and spaces) adds that item;
-- otherwise a new tracked item is created. Returns a one-line message.
--   28000: missing, wrong or revoked key (nothing is written)
--   22023: input blank or over 100 characters
create function public.add_from_token(key text, input text) returns text
language plpgsql security definer set search_path = '' as $$
declare
  owner record;
  clean_input text := regexp_replace(btrim(coalesce(input, '')), '\s+', ' ', 'g');
  item uuid;
begin
  select * into owner from private.access_key_household(key);

  if length(clean_input) not between 1 and 100 then
    raise exception 'say an item of 1 to 100 characters' using errcode = '22023';
  end if;

  select i.id into item from public.items i
  where i.household_id = owner.household_id and lower(btrim(i.name)) = lower(clean_input);

  if item is null then
    insert into public.items (household_id, name) values (owner.household_id, clean_input)
    on conflict (household_id, lower(btrim(name))) do nothing
    returning id into item;
    -- Created by someone else a moment ago: use theirs.
    if item is null then
      select i.id into item from public.items i
      where i.household_id = owner.household_id and lower(btrim(i.name)) = lower(clean_input);
    end if;
  end if;

  return private.add_item_to_list(owner.household_id, item, owner.user_id, 'shortcut');
end $$;

revoke execute on function private.access_key_hash(text) from public, anon, authenticated, service_role;
revoke execute on function private.access_key_household(text) from public, anon, authenticated, service_role;
revoke execute on function private.add_item_to_list(uuid, uuid, uuid, text) from public, anon, authenticated, service_role;

revoke execute on function public.create_access_key(text) from public, anon, service_role;
revoke execute on function public.revoke_access_key(uuid) from public, anon, service_role;
grant execute on function public.create_access_key(text) to authenticated;
grant execute on function public.revoke_access_key(uuid) to authenticated;

revoke execute on function public.add_from_token(text, text) from public, authenticated, service_role;
grant execute on function public.add_from_token(text, text) to anon;
