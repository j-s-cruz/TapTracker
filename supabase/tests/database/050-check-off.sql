-- Checking off (ADR 0002, ADR 0003): check_off_list_entry marks the entry bought and, for a
-- tracked item, records the purchase in restock_events, which nothing else can write.
begin;
select plan(10);

select tests.seed_two_households();

-- B's entry id, read now as postgres: once signed in as A, RLS hides it.
select set_config(
  'tests.b_entry',
  (select id::text from public.list_entries where household_id = tests.household_of('b_owner')),
  true
);

select tests.authenticate_as('a_member');

-- Checking off a tracked item records one purchase.
select lives_ok(
  $$ select public.check_off_list_entry(le.id) from public.list_entries le
     join public.items i on i.id = le.item_id where i.name = 'Milk' $$,
  'a member can check off Milk'
);
select isnt(
  (select checked_off_at from public.list_entries le join public.items i on i.id = le.item_id where i.name = 'Milk'),
  null,
  'the Milk entry is marked checked off'
);
select results_eq(
  $$ select i.name from public.restock_events r join public.items i on i.id = r.item_id $$,
  array['Milk'],
  'checking off Milk records one purchase of Milk'
);

-- Checking off twice doesn't record a second purchase.
select lives_ok(
  $$ select public.check_off_list_entry(le.id) from public.list_entries le
     join public.items i on i.id = le.item_id where i.name = 'Milk' $$,
  'checking off an entry again is harmless'
);
select is((select count(*)::int from public.restock_events), 1, 'still exactly one purchase');

-- Once checked off, Milk can go on the list again.
select lives_ok(
  $$ insert into public.list_entries (household_id, item_id)
     select household_id, id from public.items where name = 'Milk' $$,
  'a checked-off item can be added to the list again'
);

-- Free-text one-offs are checked off without a purchase record.
select public.check_off_list_entry(id) from public.list_entries where text = 'Candles';
select is((select count(*)::int from public.restock_events), 1, 'a one-off records no purchase');

-- B's entries and direct writes are out of reach.
select throws_ok(
  $$ select public.check_off_list_entry(current_setting('tests.b_entry')::uuid) $$,
  'P0002', null, 'A cannot check off household B''s entry, even knowing its id'
);
select throws_ok(
  $$ insert into public.restock_events (household_id, item_id)
     select household_id, id from public.items where name = 'Eggs' $$,
  '42501', null, 'purchases cannot be written directly'
);

select tests.as_anon();
select throws_ok(
  $$ select public.check_off_list_entry(gen_random_uuid()) $$,
  '42501', null, 'anon cannot call check_off_list_entry'
);

select * from finish();
rollback;
