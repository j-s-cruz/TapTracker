-- Items (ADR 0003): members manage their household's items directly; RLS keeps every other
-- household's items out of reach.
begin;
select plan(11);

select tests.seed_two_households();

select tests.authenticate_as('a_member');
select set_eq(
  $$ select name from public.items $$,
  array['Milk', 'Eggs'],
  'a member sees exactly their household''s items'
);

-- Members can add, rename and delete their own household's items.
select lives_ok(
  $$ insert into public.items (household_id, name) values (tests.household_of('a_owner'), 'Bread') $$,
  'a member can add an item'
);
select lives_ok(
  $$ update public.items set name = 'Brown eggs' where name = 'Eggs' $$,
  'a member can rename an item'
);
select lives_ok(
  $$ delete from public.items where name = 'Bread' $$,
  'a member can delete an item'
);

-- Names are unique per household, ignoring case.
select throws_ok(
  $$ insert into public.items (household_id, name) values (tests.household_of('a_owner'), 'milk') $$,
  '23505', null, 'a household cannot have "milk" next to "Milk"'
);

-- Nothing reaches household B.
select throws_ok(
  $$ insert into public.items (household_id, name) values (tests.household_of('b_owner'), 'Gift') $$,
  '42501', null, 'A cannot add an item to household B'
);
update public.items set name = 'Hacked' where name = 'Coffee';
delete from public.items where name = 'Coffee';
select throws_ok(
  $$ update public.items set household_id = tests.household_of('b_owner') $$,
  '42501', null, 'A cannot move an item to household B'
);

reset role;
select results_eq(
  $$ select name from public.items where household_id = tests.household_of('b_owner') $$,
  array['Coffee'],
  'A''s update and delete left B''s item untouched'
);

-- The same name is fine in two different households.
select lives_ok(
  $$ insert into public.items (household_id, name) values (tests.household_of('b_owner'), 'Milk') $$,
  'two households can both have Milk'
);

-- Empty names are refused.
select throws_ok(
  $$ insert into public.items (household_id, name) values (tests.household_of('a_owner'), '   ') $$,
  '23514', null, 'an item name cannot be blank'
);

select tests.as_anon();
select throws_ok($$ select id from public.items $$, '42501', null, 'anon cannot read items');

select * from finish();
rollback;
