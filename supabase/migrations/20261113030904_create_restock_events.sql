-- Restock events: each time a tracked item was bought, i.e. checked off the list (M1;
-- ADR 0002). The purchase history predictions learn from. Written only by
-- public.check_off_list_entry, so it always matches the list.
-- Personal data: who checked the item off (user id).

create table public.restock_events (
  id            uuid primary key default gen_random_uuid(),
  household_id  uuid not null references public.households (id) on delete cascade,
  item_id       uuid not null,
  list_entry_id uuid references public.list_entries (id) on delete set null,
  bought_at     timestamptz not null default now(),
  created_by    uuid references auth.users (id) on delete set null,

  constraint restock_events_item_fkey foreign key (household_id, item_id)
    references public.items (household_id, id) on delete cascade
);

-- Predictions read an item's purchases in time order.
create index restock_events_item_bought_at_idx
  on public.restock_events (household_id, item_id, bought_at desc);

alter table public.restock_events enable row level security;
revoke all on public.restock_events from anon, authenticated, service_role;
