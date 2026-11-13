-- Undoing a check-off (M1 task 4; ADR 0002, ADR 0003): uncheck_list_entry reopens the entry
-- and deletes the purchase it recorded, for a mis-tap in the store. Only your own household,
-- only within 24 hours, and never into a duplicate.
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

-- Check off Milk, then undo it: back on the list, purchase gone.
select public.check_off_list_entry(le.id) from public.list_entries le
  join public.items i on i.id = le.item_id where i.name = 'Milk';
select lives_ok(
  $$ select public.uncheck_list_entry(le.id) from public.list_entries le
     join public.items i on i.id = le.item_id where i.name = 'Milk' $$,
  'a member can undo checking off Milk'
);
select is(
  (select checked_off_at from public.list_entries le join public.items i on i.id = le.item_id where i.name = 'Milk'),
  null,
  'Milk is open again'
);
select is((select count(*)::int from public.restock_events), 0, 'the purchase record is gone');

-- Undoing an open entry does nothing.
select lives_ok(
  $$ select public.uncheck_list_entry(le.id) from public.list_entries le
     join public.items i on i.id = le.item_id where i.name = 'Milk' $$,
  'undoing an entry that is still open is harmless'
);

-- One-offs can be undone too.
select public.check_off_list_entry(id) from public.list_entries where text = 'Candles';
select public.uncheck_list_entry(id) from public.list_entries where text = 'Candles';
select is(
  (select checked_off_at from public.list_entries where text = 'Candles'),
  null,
  'a one-off can be undone'
);

-- Undo can't create a duplicate: Milk checked off, then added again, then undo the old one.
select public.check_off_list_entry(le.id) from public.list_entries le
  join public.items i on i.id = le.item_id where i.name = 'Milk';
select set_config(
  'tests.old_milk',
  (select le.id::text from public.list_entries le join public.items i on i.id = le.item_id
   where i.name = 'Milk' and le.checked_off_at is not null),
  true
);
insert into public.list_entries (household_id, item_id)
  select household_id, id from public.items where name = 'Milk';
select throws_ok(
  $$ select public.uncheck_list_entry(current_setting('tests.old_milk')::uuid) $$,
  '23505', null, 'undo refuses when the item is already back on the list'
);
select is(
  (select count(*)::int from public.restock_events),
  1,
  'a refused undo keeps the purchase record'
);

-- Only within 24 hours.
reset role;
update public.list_entries set checked_off_at = now() - interval '25 hours'
  where id = current_setting('tests.old_milk')::uuid;
select tests.authenticate_as('a_member');
select throws_ok(
  $$ select public.uncheck_list_entry(current_setting('tests.old_milk')::uuid) $$,
  'P0001', null, 'a check-off older than 24 hours cannot be undone'
);

-- Never another household's entry.
select throws_ok(
  $$ select public.uncheck_list_entry(current_setting('tests.b_entry')::uuid) $$,
  'P0002', null, 'A cannot undo household B''s entry, even knowing its id'
);

select tests.as_anon();
select throws_ok(
  $$ select public.uncheck_list_entry(gen_random_uuid()) $$,
  '42501', null, 'anon cannot call uncheck_list_entry'
);

select * from finish();
rollback;
