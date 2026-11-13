-- Households and their members (M1; ADR 0003). Every household data table carries
-- household_id, and RLS lets a user reach only the households they're a member of.
-- Personal data: which user belongs to which household (user ids only).

create table public.households (
  id         uuid primary key default gen_random_uuid(),
  name       text not null default 'My household' check (length(btrim(name)) between 1 and 100),
  created_at timestamptz not null default now()
);

create table public.household_members (
  household_id uuid not null references public.households (id) on delete cascade,
  user_id      uuid not null references auth.users (id) on delete cascade,
  role         text not null check (role in ('owner', 'member')),
  created_at   timestamptz not null default now(),
  primary key (household_id, user_id)
);

create index household_members_user_id_idx on public.household_members (user_id);

alter table public.households enable row level security;
alter table public.household_members enable row level security;
revoke all on public.households from anon, authenticated, service_role;
revoke all on public.household_members from anon, authenticated, service_role;
-- Signed-in users get `select` in the policies migration; nobody writes these directly.

-- The households the current user belongs to. Every policy asks this, never the table, so a
-- later change to membership (invites, roles) touches this function only. `security definer`
-- so it reads household_members without recursing into that table's own policy; policies wrap
-- it in `(select …)` so Postgres runs it once per query, not once per row.
create function private.user_household_ids() returns setof uuid
language sql stable security definer set search_path = '' as $$
  select hm.household_id from public.household_members hm where hm.user_id = (select auth.uid())
$$;

revoke execute on function private.user_household_ids() from public, anon;
grant execute on function private.user_household_ids() to authenticated;

-- Every new user gets their own household, as its owner (ADR 0003). Runs as the function owner,
-- so it can write tables signed-in users can't.
create function private.create_household_for_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  new_household_id uuid;
begin
  insert into public.households default values returning id into new_household_id;
  insert into public.household_members (household_id, user_id, role)
  values (new_household_id, new.id, 'owner');
  return new;
end $$;

revoke execute on function private.create_household_for_new_user() from public, anon, authenticated;

create trigger on_auth_user_created_create_household
  after insert on auth.users
  for each row execute function private.create_household_for_new_user();
