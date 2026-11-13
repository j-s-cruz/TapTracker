-- Households and memberships (ADR 0003): sign-up creates your household; you see only your
-- own households and their members; nobody writes memberships directly, so nobody can join
-- another household.
begin;
select plan(10);

select tests.seed_two_households();

-- Sign-up made a household with the new user as its only owner.
select results_eq(
  $$ select role from public.household_members where user_id = tests.uid('b_owner') $$,
  array['owner'],
  'sign-up creates a household with the new user as owner'
);

select tests.authenticate_as('a_owner');
select results_eq(
  $$ select id from public.households $$,
  $$ select tests.household_of('a_owner') $$,
  'an owner sees exactly their own household'
);
select is(
  (select count(*)::int from public.household_members),
  2,
  'an owner sees both members of their household'
);
select is_empty(
  $$ select 1 from public.household_members where user_id = tests.uid('b_owner') $$,
  'A cannot see who is in household B'
);
select is_empty(
  $$ select 1 from public.households where id = tests.household_of('b_owner') $$,
  'A cannot see household B'
);

-- Nobody writes memberships or households directly.
select throws_ok(
  $$ insert into public.household_members (household_id, user_id, role)
     values (tests.household_of('b_owner'), tests.uid('a_owner'), 'member') $$,
  '42501', null, 'A cannot add themselves to household B'
);
select throws_ok(
  $$ update public.household_members set role = 'owner' where user_id = tests.uid('a_member') $$,
  '42501', null, 'an owner cannot change roles directly'
);
select throws_ok(
  $$ delete from public.household_members where user_id = tests.uid('a_member') $$,
  '42501', null, 'an owner cannot remove members directly'
);
select throws_ok(
  $$ insert into public.households (name) values ('Sneaky') $$,
  '42501', null, 'signed-in users cannot create households directly'
);

select tests.as_anon();
select throws_ok(
  $$ select id from public.households $$,
  '42501', null, 'anon cannot read households'
);

select * from finish();
rollback;
