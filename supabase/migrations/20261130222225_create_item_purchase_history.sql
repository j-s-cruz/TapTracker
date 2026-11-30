-- Purchase history for predictions (M3 task 4; ADR 0007): one row per item, with everything the
-- Items page needs to predict it. One row however many purchases there are, so the API's row
-- limit can't cut an item's history short.
--   - recent_purchases: its newest 20 check-offs, newest first; empty if never bought.
--   - last_quantity: how many were bought in the latest one; null if that isn't known (its list
--     entry is gone) or it was never bought.
-- security_invoker, so it reads with the caller's rights and each table's RLS still applies
-- (supabase/README.md: views over household data).

create view public.item_purchase_history with (security_invoker = true) as
select
  i.id as item_id,
  i.household_id,
  i.name,
  i.category,
  i.package_size,
  coalesce(p.recent_purchases, '{}') as recent_purchases,
  p.last_quantity
from public.items i
cross join lateral (
  select
    array_agg(r.bought_at order by r.bought_at desc, r.id desc) as recent_purchases,
    (array_agg(r.quantity order by r.bought_at desc, r.id desc))[1] as last_quantity
  from (
    -- Uses restock_events_item_bought_at_idx. The quantity comes only from an entry in the
    -- item's own household: list_entry_id alone doesn't guarantee that.
    select re.id, re.bought_at, le.quantity
    from public.restock_events re
    left join public.list_entries le
      on le.id = re.list_entry_id and le.household_id = re.household_id
    where re.household_id = i.household_id and re.item_id = i.id
    order by re.bought_at desc, re.id desc
    limit 20
  ) r
) p;

revoke all on public.item_purchase_history from anon, authenticated, service_role;
grant select on public.item_purchase_history to authenticated;
