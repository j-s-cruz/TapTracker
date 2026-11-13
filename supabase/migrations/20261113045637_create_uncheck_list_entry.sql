-- Undo a check-off (M1 task 4; ADR 0002): reopen the entry and delete the purchase it recorded,
-- in one transaction, for a mis-tap in the store.
--   - Only entries in the caller's households; anything else is "not found" (P0002).
--   - Only within 24 hours of the check-off (P0001), so purchase history settles.
--   - Undoing an open entry does nothing.
--   - If the item is already back on the list, the one-open-entry index refuses (23505) and
--     nothing changes.
create function public.uncheck_list_entry(entry_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  entry public.list_entries;
begin
  select * into entry
  from public.list_entries le
  where le.id = entry_id
    and le.household_id in (select private.user_household_ids())
  for update;

  if not found then
    raise exception 'list entry % not found', entry_id using errcode = 'P0002';
  end if;

  if entry.checked_off_at is null then
    return;
  end if;

  if entry.checked_off_at < now() - interval '24 hours' then
    raise exception 'list entry % was checked off more than 24 hours ago', entry_id
      using errcode = 'P0001';
  end if;

  delete from public.restock_events where list_entry_id = entry.id;
  update public.list_entries set checked_off_at = null where id = entry.id;
end $$;

revoke execute on function public.uncheck_list_entry(uuid) from public, anon, service_role;
grant execute on function public.uncheck_list_entry(uuid) to authenticated;
