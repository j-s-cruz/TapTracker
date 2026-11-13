-- List entries (ADR 0001, ADR 0003): what's on the list now. Either a tracked item or free text,
-- at most one open entry per item, and never anything of another household.
begin;
select plan(13);

select tests.seed_two_households();

select tests.authenticate_as('a_member');
select is(
  (select count(*)::int from public.list_entries),
  2,
  'a member sees their household''s two open entries'
);

-- Free-text one-offs and tracked items both work; created_by is filled in automatically.
select lives_ok(
  $$ insert into public.list_entries (household_id, text, quantity, note)
     values (tests.household_of('a_owner'), 'Birthday card', 2, 'one funny, one nice') $$,
  'a member can add a free-text one-off'
);
select is(
  (select created_by from public.list_entries where text = 'Birthday card'),
  tests.uid('a_member'),
  'created_by is the signed-in user'
);
select lives_ok(
  $$ insert into public.list_entries (household_id, item_id, source)
     select household_id, id, 'tag' from public.items where name = 'Eggs' $$,
  'a member can add a tracked item'
);

-- A second open entry for the same item is refused (how duplicate taps are caught).
select throws_ok(
  $$ insert into public.list_entries (household_id, item_id)
     select household_id, id from public.items where name = 'Milk' $$,
  '23505', null, 'an item cannot be on the list twice'
);

-- An entry is an item or free text, never both or neither.
select throws_ok(
  $$ insert into public.list_entries (household_id) values (tests.household_of('a_owner')) $$,
  '23514', null, 'an entry needs an item or text'
);
select throws_ok(
  $$ insert into public.list_entries (household_id, item_id, text)
     select household_id, id, 'Also text' from public.items where name = 'Eggs' $$,
  '23514', null, 'an entry cannot have both an item and text'
);
select throws_ok(
  $$ insert into public.list_entries (household_id, text, source)
     values (tests.household_of('a_owner'), 'Bread', 'magic') $$,
  '23514', null, 'source must be one of the known values'
);

-- Members can edit quantity and note, and remove entries.
select lives_ok(
  $$ update public.list_entries set quantity = 3, note = 'the big jug'
     where item_id = (select id from public.items where name = 'Milk') $$,
  'a member can change quantity and note'
);

-- Nothing reaches household B.
select throws_ok(
  $$ insert into public.list_entries (household_id, text) values (tests.household_of('b_owner'), 'Spam') $$,
  '42501', null, 'A cannot add to household B''s list'
);
delete from public.list_entries where household_id = tests.household_of('b_owner');

reset role;
-- B's item can't be put on A's list, even by a direct insert (composite key, not just RLS).
-- Tea has no open entry, so only the household check can refuse it.
insert into public.items (household_id, name) values (tests.household_of('b_owner'), 'Tea');
select throws_ok(
  $$ insert into public.list_entries (household_id, item_id)
     select tests.household_of('a_owner'), id from public.items where name = 'Tea' $$,
  '23503', null, 'A''s list cannot point at B''s item'
);
select is(
  (select count(*)::int from public.list_entries where household_id = tests.household_of('b_owner')),
  1,
  'A''s delete left B''s list untouched'
);

select tests.as_anon();
select throws_ok($$ select id from public.list_entries $$, '42501', null, 'anon cannot read list entries');

select * from finish();
rollback;
