-- Test helpers shared by every database test (ADR 0003). Not wrapped in begin/rollback, so the
-- functions stay available to the files that run after this one (`supabase test db` runs them
-- in alphabetical order). They live in a `tests` schema the Data API never exposes.
-- Fictional data only.

create schema if not exists tests;
grant usage on schema tests to anon, authenticated;

-- A fictional user, found later by its identifier (e.g. 'a_owner'). Inserting into auth.users
-- fires the sign-up trigger, so every test user gets their own household, as in real life.
create or replace function tests.create_user(identifier text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  new_id uuid := gen_random_uuid();
begin
  insert into auth.users (id, instance_id, aud, role, email, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
  values (new_id, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
          identifier || '@example.com', '{}'::jsonb, jsonb_build_object('test_identifier', identifier), now(), now());
  return new_id;
end $$;

create or replace function tests.uid(identifier text) returns uuid
language sql stable security definer set search_path = '' as $$
  select id from auth.users where raw_user_meta_data ->> 'test_identifier' = identifier
$$;

-- The household a test user owns (the one the sign-up trigger made for them).
-- plpgsql, so it can be created before the tables exist.
create or replace function tests.household_of(identifier text) returns uuid
language plpgsql stable security definer set search_path = '' as $$
begin
  return (
    select hm.household_id from public.household_members hm
    where hm.user_id = tests.uid(identifier) and hm.role = 'owner'
  );
end $$;

-- Act as a signed-in user, exactly as a request from the app would: the `authenticated` role
-- plus that user's claims. Never assert access as `postgres`, which bypasses row-level security.
-- Not `security definer`: switching role isn't allowed inside one.
create or replace function tests.authenticate_as(identifier text) returns void
language plpgsql as $$
declare
  user_id uuid := tests.uid(identifier);
begin
  if user_id is null then
    raise exception 'tests.authenticate_as: no test user %', identifier;
  end if;
  perform set_config('request.jwt.claims',
    json_build_object('sub', user_id::text, 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);
end $$;

-- Act as a signed-out visitor.
create or replace function tests.as_anon() returns void
language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('role', 'anon')::text, true);
  perform set_config('role', 'anon', true);
end $$;

-- Two fictional households, inserted as `postgres` (the test's session role):
--
--   Household A (a_owner)                 Household B (b_owner)
--   ├─ members: a_owner (owner), a_member  └─ members: b_owner (owner)
--   ├─ items: Milk, Eggs                   ├─ items: Coffee
--   └─ list: Milk (open), "Candles" (open) └─ list: Coffee (open)
--
-- a_member also owns the household their own sign-up created; tests about household A use
-- tests.household_of('a_owner').
create or replace function tests.seed_two_households() returns void
language plpgsql as $$
declare
  a uuid;
  b uuid;
begin
  perform tests.create_user('a_owner');
  perform tests.create_user('a_member');
  perform tests.create_user('b_owner');
  a := tests.household_of('a_owner');
  b := tests.household_of('b_owner');

  insert into public.household_members (household_id, user_id, role)
  values (a, tests.uid('a_member'), 'member');

  insert into public.items (household_id, name) values (a, 'Milk'), (a, 'Eggs'), (b, 'Coffee');

  insert into public.list_entries (household_id, item_id, text) values
    (a, (select id from public.items where household_id = a and name = 'Milk'), null),
    (a, null, 'Candles'),
    (b, (select id from public.items where household_id = b and name = 'Coffee'), null);
end $$;

grant execute on all functions in schema tests to anon, authenticated;

-- pg_prove needs a plan in every file.
select plan(2);
select has_extension('pgtap', 'pgTAP is installed for database tests');
select has_function('tests', 'seed_two_households', 'the shared test fixture exists');
select * from finish();
