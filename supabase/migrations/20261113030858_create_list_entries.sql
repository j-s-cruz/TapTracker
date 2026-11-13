-- List entries: what's on the grocery list (M1; ADR 0001, ADR 0003). Either a tracked item
-- or free text for a one-off. An entry stays after it's checked off, as history.
-- Personal data: who added the entry (user id).

create table public.list_entries (
  id             uuid primary key default gen_random_uuid(),
  household_id   uuid not null references public.households (id) on delete cascade,
  item_id        uuid,
  text           text check (text is null or length(btrim(text)) between 1 and 200),
  quantity       integer not null default 1 check (quantity between 1 and 999),
  note           text check (note is null or length(note) <= 200),
  source         text not null default 'manual'
                 check (source in ('manual', 'tag', 'shortcut', 'prediction')),
  created_by     uuid default auth.uid() references auth.users (id) on delete set null,
  created_at     timestamptz not null default now(),
  -- Set only by public.check_off_list_entry, together with the purchase record.
  checked_off_at timestamptz,

  constraint list_entries_item_or_text check ((item_id is null) <> (text is null)),
  -- The item must be in the entry's own household, enforced by the database, not only RLS.
  constraint list_entries_item_fkey foreign key (household_id, item_id)
    references public.items (household_id, id) on delete cascade
);

-- At most one open entry per item: a second sticker tap finds it instead of adding a duplicate.
create unique index list_entries_one_open_per_item_key
  on public.list_entries (item_id) where checked_off_at is null and item_id is not null;

-- The list page: a household's open entries, newest first.
create index list_entries_open_idx
  on public.list_entries (household_id, created_at desc) where checked_off_at is null;

alter table public.list_entries enable row level security;
revoke all on public.list_entries from anon, authenticated, service_role;
