-- Reminder keys (M4a task 2; ADR 0008). A reminder key can add items, like any access key
-- (ADR 0005), and can also read what its own household's predictions need. Every existing key
-- stays add-only, and nothing can change what a key can do after it's made.
-- Personal data: none new is stored. running_low_from_token lets a reminder key read item names,
-- when they were bought, and the time zone (roughly where the household is).

alter table public.access_keys
  add column can_read_running_low boolean not null default false;

grant select (can_read_running_low) on public.access_keys to authenticated;

-- Make a reminder key, with the same checks and the same one-time result as create_access_key.
create function public.create_reminder_key(key_name text) returns text
language plpgsql security definer set search_path = '' as $$
declare
  new_key text := public.create_access_key(key_name);
begin
  update public.access_keys set can_read_running_low = true
  where key_hash = private.access_key_hash(new_key);

  return new_key;
end $$;

-- What GET /api/running-low calls, as `anon` with the key: what the shared calculation needs to
-- predict the key's household's items. Returns one JSON value, so the API's row limit can't
-- leave items out:
--   { "time_zone": "America/Toronto" or null,
--     "items": [{ "name": "Milk", "recent_purchases": [newest 20 check-offs, newest first] }] }
-- It leaves out items that are hidden, were checked off fewer than 2 times (too few for any
-- prediction), or are on the list, as the item or as a one-off with the same name.
--   28000: missing, wrong or revoked key, or its owner has left the household (checked first)
--   42501: the key can only add items
-- An error also undoes the key check's update of last_used_at.
create function public.running_low_from_token(key text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  owner record;
begin
  select * into owner from private.access_key_household(key);

  if not exists (
    select 1 from public.access_keys k
    where k.key_hash = private.access_key_hash(key) and k.can_read_running_low
  ) then
    raise exception 'this access key can only add items' using errcode = '42501';
  end if;

  -- This runs as the function's owner, so RLS doesn't apply: every table and view below must be
  -- limited to the key's household.
  return (
    select jsonb_build_object(
      'time_zone', h.time_zone,
      'items', (
        select coalesce(
          jsonb_agg(
            jsonb_build_object('name', p.name, 'recent_purchases', p.recent_purchases)
            order by p.name, p.item_id
          ),
          '[]'
        )
        from public.item_purchase_history p
        join public.items i on i.household_id = p.household_id and i.id = p.item_id
        where p.household_id = owner.household_id
          and i.hidden_at is null
          and cardinality(p.recent_purchases) >= 2
          and not exists (
            select 1 from public.list_entries le
            where le.household_id = owner.household_id
              and le.checked_off_at is null
              and (le.item_id = p.item_id or lower(btrim(le.text)) = lower(btrim(p.name)))
          )
      )
    )
    from public.households h
    where h.id = owner.household_id
  );
end $$;

revoke execute on function public.create_reminder_key(text) from public, anon, service_role;
grant execute on function public.create_reminder_key(text) to authenticated;

revoke execute on function public.running_low_from_token(text)
  from public, authenticated, service_role;
grant execute on function public.running_low_from_token(text) to anon;
