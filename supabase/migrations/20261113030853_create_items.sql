-- Items: the things a household tracks, e.g. "Milk (2%)" (M1; ADR 0003). List entries,
-- purchases, stickers and predictions all point at an item.
-- Personal data: none (grocery names only).

create table public.items (
  id           uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  name         text not null check (length(btrim(name)) between 1 and 100),
  category     text check (category is null or length(btrim(category)) between 1 and 50),
  -- Free text for now ("1 gal", "12 eggs"); predictions turn it into a quantity in M3.
  package_size text check (package_size is null or length(btrim(package_size)) between 1 and 50),
  created_at   timestamptz not null default now(),

  -- Target of the composite foreign keys that keep list entries and purchases in the item's
  -- own household.
  constraint items_household_id_id_key unique (household_id, id)
);

-- One "Milk" per household, ignoring case and surrounding spaces.
create unique index items_household_id_name_key on public.items (household_id, lower(btrim(name)));

alter table public.items enable row level security;
revoke all on public.items from anon, authenticated, service_role;
