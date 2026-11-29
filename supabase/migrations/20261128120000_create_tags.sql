-- Stickers (M2b; ADR 0001, ADR 0006). `tags` maps a sticker's random tag_id to one of the
-- household's items; reassigning a sticker is an update, the sticker itself is never rewritten.
-- `tag_taps` records every tap, duplicates included, as a "ran out" signal for predictions.
-- Personal data: who created a sticker and who tapped it, and when (user ids, times).

create table public.tags (
  -- Random base62 from packages/shared (generateTagId), written on the sticker as /t/<tag_id>.
  tag_id       text primary key check (tag_id ~ '^[0-9A-Za-z]{12,32}$'),
  household_id uuid not null references public.households (id) on delete cascade,
  item_id      uuid not null,
  created_by   uuid default auth.uid() references auth.users (id) on delete set null,
  created_at   timestamptz not null default now(),

  -- Target of tag_taps' composite key, so a tap stays in its sticker's household.
  constraint tags_household_id_tag_id_key unique (household_id, tag_id),
  -- The item must be in the sticker's own household. Deleting the item deletes its stickers.
  constraint tags_item_fkey foreign key (household_id, item_id)
    references public.items (household_id, id) on delete cascade
);

create index tags_item_idx on public.tags (household_id, item_id);

alter table public.tags enable row level security;
revoke all on public.tags from anon, authenticated, service_role;

-- Members create, reassign (item_id only) and delete their household's stickers directly.
grant select, delete on public.tags to authenticated;
grant insert (household_id, tag_id, item_id) on public.tags to authenticated;
grant update (item_id) on public.tags to authenticated;

create policy tags_household_access on public.tags
  for all to authenticated
  using (household_id in (select private.user_household_ids()))
  with check (household_id in (select private.user_household_ids()));

create table public.tag_taps (
  id           uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  -- Null once the sticker is deleted; the tap stays as history of its item.
  tag_id       text,
  -- The item the sticker meant at the time of the tap.
  item_id      uuid not null,
  tapped_by    uuid references auth.users (id) on delete set null,
  -- 'shortcut': an iOS NFC automation with an access key; 'link': a visit to /t/<tag_id>.
  via          text not null check (via in ('shortcut', 'link')),
  -- Whether the tap put the item on the list (false: it was already there).
  added        boolean not null,
  tapped_at    timestamptz not null default now(),

  constraint tag_taps_tag_fkey foreign key (household_id, tag_id)
    references public.tags (household_id, tag_id) on delete set null (tag_id),
  constraint tag_taps_item_fkey foreign key (household_id, item_id)
    references public.items (household_id, id) on delete cascade
);

create index tag_taps_item_idx on public.tag_taps (household_id, item_id, tapped_at desc);

alter table public.tag_taps enable row level security;
revoke all on public.tag_taps from anon, authenticated, service_role;

-- Read-only: only the tap functions below write taps, so they can't be forged.
grant select on public.tag_taps to authenticated;

create policy tag_taps_select on public.tag_taps
  for select to authenticated
  using (household_id in (select private.user_household_ids()));

-- Refuse a tag id that can't be one, before looking anything up (22023).
create function private.check_tag_id(tag text) returns void
language plpgsql immutable set search_path = '' as $$
begin
  if tag is null or tag !~ '^[0-9A-Za-z]{12,32}$' then
    raise exception 'not a sticker id' using errcode = '22023';
  end if;
end $$;

-- One tap of a household's sticker: add its item to the list (or say it's already there) and
-- record the tap. A sticker of any other household is "not found" (P0002) and writes nothing.
create function private.tap_tag(household uuid, tag text, tapped_by uuid, tap_via text)
returns text
language plpgsql security definer set search_path = '' as $$
declare
  item uuid;
  already boolean;
  message text;
begin
  select t.item_id into item from public.tags t
  where t.household_id = household and t.tag_id = tag;
  if item is null then
    raise exception 'sticker not found' using errcode = 'P0002';
  end if;

  -- For the tap record only; add_item_to_list itself refuses duplicates.
  already := exists (
    select 1 from public.list_entries le
    where le.item_id = item and le.checked_off_at is null
  );
  message := private.add_item_to_list(household, item, tapped_by, 'tag');

  insert into public.tag_taps (household_id, tag_id, item_id, tapped_by, via, added)
  values (household, tag, item, tapped_by, tap_via, not already);

  return message;
end $$;

-- What a sticker's NFC automation calls through POST /api/list (ADR 0006), as `anon` with the
-- access key: tap one of the key's household's stickers. Returns a one-line message.
--   28000: missing, wrong or revoked key (checked first; nothing is written)
--   22023: not a sticker id
--   P0002: no such sticker in the key's household
create function public.add_tag_from_token(key text, tag text) returns text
language plpgsql security definer set search_path = '' as $$
declare
  owner record;
begin
  select * into owner from private.access_key_household(key);
  perform private.check_tag_id(tag);
  return private.tap_tag(owner.household_id, tag, owner.user_id, 'shortcut');
end $$;

-- What the /t/<tag_id> page calls for a signed-in member (ADR 0001 stage 2): tap one of the
-- caller's households' stickers. Same errors as add_tag_from_token, without the key.
create function public.add_tag(tag text) returns text
language plpgsql security definer set search_path = '' as $$
declare
  household uuid;
begin
  perform private.check_tag_id(tag);

  select t.household_id into household from public.tags t
  where t.tag_id = tag and t.household_id in (select private.user_household_ids());
  if household is null then
    raise exception 'sticker not found' using errcode = 'P0002';
  end if;

  return private.tap_tag(household, tag, (select auth.uid()), 'link');
end $$;

revoke execute on function private.check_tag_id(text) from public, anon, authenticated, service_role;
revoke execute on function private.tap_tag(uuid, text, uuid, text) from public, anon, authenticated, service_role;

revoke execute on function public.add_tag_from_token(text, text) from public, authenticated, service_role;
grant execute on function public.add_tag_from_token(text, text) to anon;

revoke execute on function public.add_tag(text) from public, anon, service_role;
grant execute on function public.add_tag(text) to authenticated;
