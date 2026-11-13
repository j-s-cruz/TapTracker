-- Access for signed-in users (M1; ADR 0003). Every policy has the same test: the row's
-- household is one of the caller's. Signed-out visitors get nothing.
--
-- Write rules:
--   - households, household_members, restock_events: read-only. Written by the sign-up trigger
--     and check_off_list_entry.
--   - items, list_entries: members write directly. Column grants leave out household_id on
--     update (no moving rows between households), list_entries.item_id on update, and
--     checked_off_at (only check_off_list_entry sets it, with the purchase record).

-- Households and members: read your own.
grant select on public.households to authenticated;
grant select on public.household_members to authenticated;

create policy households_select on public.households
  for select to authenticated
  using (id in (select private.user_household_ids()));

create policy household_members_select on public.household_members
  for select to authenticated
  using (household_id in (select private.user_household_ids()));

-- Items: full access within your households.
grant select, delete on public.items to authenticated;
grant insert (household_id, name, category, package_size) on public.items to authenticated;
grant update (name, category, package_size) on public.items to authenticated;

create policy items_household_access on public.items
  for all to authenticated
  using (household_id in (select private.user_household_ids()))
  with check (household_id in (select private.user_household_ids()));

-- List entries: full access within your households; created_by and checked_off_at are not
-- writable, so created_by always comes from its default, auth.uid().
grant select, delete on public.list_entries to authenticated;
grant insert (household_id, item_id, text, quantity, note, source) on public.list_entries to authenticated;
grant update (text, quantity, note) on public.list_entries to authenticated;

create policy list_entries_household_access on public.list_entries
  for all to authenticated
  using (household_id in (select private.user_household_ids()))
  with check (household_id in (select private.user_household_ids()));

-- Purchases: read your own.
grant select on public.restock_events to authenticated;

create policy restock_events_select on public.restock_events
  for select to authenticated
  using (household_id in (select private.user_household_ids()));

-- Check off a list entry (ADR 0002): mark it bought and, for a tracked item, record the
-- purchase, in one transaction. Checking off an already checked-off entry does nothing.
-- An entry outside your households raises "not found" (P0002), whether or not it exists.
create function public.check_off_list_entry(entry_id uuid) returns void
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

  if entry.checked_off_at is not null then
    return;
  end if;

  update public.list_entries set checked_off_at = now() where id = entry.id;

  if entry.item_id is not null then
    insert into public.restock_events (household_id, item_id, list_entry_id, created_by)
    values (entry.household_id, entry.item_id, entry.id, (select auth.uid()));
  end if;
end $$;

revoke execute on function public.check_off_list_entry(uuid) from public, anon, service_role;
grant execute on function public.check_off_list_entry(uuid) to authenticated;
