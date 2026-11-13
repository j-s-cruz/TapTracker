-- History for the Add screen (M1 task 4b; MyFitnessPal-style Recent and Frequent lists).
--   - items.hidden_at: a member hid the item from Recent/Frequent. It still appears in search,
--     and adding it again clears the flag. Members may set and clear it (column grant below).
--   - item_history: per item, when it was last added to the list, last bought, and how many
--     times it was bought in the last 90 days. security_invoker, so it reads with the caller's
--     rights and each table's RLS still applies (supabase/README.md: views over household data).

alter table public.items add column hidden_at timestamptz;

grant update (hidden_at) on public.items to authenticated;

-- "Last added" per item, for the Recent list.
create index list_entries_item_created_at_idx
  on public.list_entries (household_id, item_id, created_at desc)
  where item_id is not null;

create view public.item_history with (security_invoker = true) as
select
  i.id as item_id,
  i.household_id,
  i.name,
  i.hidden_at,
  (select max(le.created_at) from public.list_entries le
   where le.household_id = i.household_id and le.item_id = i.id) as last_added_at,
  (select max(r.bought_at) from public.restock_events r
   where r.household_id = i.household_id and r.item_id = i.id) as last_bought_at,
  (select count(*)::integer from public.restock_events r
   where r.household_id = i.household_id and r.item_id = i.id
     and r.bought_at > now() - interval '90 days') as times_bought_90d
from public.items i;

revoke all on public.item_history from anon, authenticated, service_role;
grant select on public.item_history to authenticated;
