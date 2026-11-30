-- Household settings (M3 task 4; ADR 0007): any member saves the number of people and the time
-- zone with update_household_settings, the only way to change them. Both are optional.
begin;
select plan(35);

select tests.seed_two_households();

select set_config('tests.a', tests.household_of('a_owner')::text, true);
select set_config('tests.b', tests.household_of('b_owner')::text, true);

-- B's settings, so the tests can prove A can't read or change them.
select tests.authenticate_as('b_owner');
select lives_ok(
  $$ select public.update_household_settings(
       current_setting('tests.b')::uuid, 3, 'America/Vancouver') $$,
  'B can save their own settings'
);
reset role;

select tests.authenticate_as('a_owner');
select results_eq(
  $$ select household_size, time_zone from public.households $$,
  $$ values (null::integer, null::text) $$,
  'both settings start empty, and A sees only their own'
);

-- Owners and members can save, at both ends of the range.
select lives_ok(
  $$ select public.update_household_settings(
       current_setting('tests.a')::uuid, 1, 'America/Toronto') $$,
  'an owner can save 1 person and a time zone'
);
select results_eq(
  $$ select household_size, time_zone from public.households $$,
  $$ values (1, 'America/Toronto'::text) $$,
  'the owner''s settings are saved'
);
reset role;

select tests.authenticate_as('a_member');
select lives_ok(
  $$ select public.update_household_settings(current_setting('tests.a')::uuid, 20, 'UTC') $$,
  'a member can save 20 people and UTC'
);
select results_eq(
  $$ select household_size, time_zone from public.households
     where id = current_setting('tests.a')::uuid $$,
  $$ values (20, 'UTC'::text) $$,
  'the member''s settings are saved'
);

-- Each setting can be cleared on its own, or both at once.
select public.update_household_settings(current_setting('tests.a')::uuid, null, 'UTC');
select results_eq(
  $$ select household_size, time_zone from public.households
     where id = current_setting('tests.a')::uuid $$,
  $$ values (null::integer, 'UTC'::text) $$,
  'the number of people can be cleared on its own'
);
select public.update_household_settings(current_setting('tests.a')::uuid, 2, null);
select results_eq(
  $$ select household_size, time_zone from public.households
     where id = current_setting('tests.a')::uuid $$,
  $$ values (2, null::text) $$,
  'the time zone can be cleared on its own'
);
select public.update_household_settings(current_setting('tests.a')::uuid);
select results_eq(
  $$ select household_size, time_zone from public.households
     where id = current_setting('tests.a')::uuid $$,
  $$ values (null::integer, null::text) $$,
  'leaving both out clears both'
);

-- Standard region names, including hyphens, three parts and an older name devices still use.
select lives_ok(
  format('select public.update_household_settings(%L, 4, %L)', current_setting('tests.a'), zone),
  zone || ' is accepted'
)
from unnest(array[
  'America/Port-au-Prince', 'America/Argentina/Buenos_Aires', 'Asia/Calcutta', 'America/Toronto'
]) as zone;

-- Invalid values fail, and neither setting changes (checked below: still 4 and Toronto).
select throws_ok(
  format('select public.update_household_settings(%L, %s, %L)',
         current_setting('tests.a'), people, 'UTC'),
  '22023', null, people || ' people is refused'
)
from unnest(array[-1, 0, 21]) as people;

select throws_ok(
  format('select public.update_household_settings(%L, 9, %L)', current_setting('tests.a'), zone),
  '22023', null, 'time zone "' || zone || '" is refused'
)
from unnest(array[
  'Mars/Olympus', '', ' America/Toronto', 'america/toronto', 'EST', 'Factory', 'localtime',
  'posix/America/Toronto'
]) as zone;

select results_eq(
  $$ select household_size, time_zone from public.households
     where id = current_setting('tests.a')::uuid $$,
  $$ values (4, 'America/Toronto'::text) $$,
  'an invalid value changes neither setting'
);

-- Other households: "not found" whether or not they exist, before the values are checked.
select throws_ok(
  $$ select public.update_household_settings(current_setting('tests.b')::uuid, 9, 'UTC') $$,
  'P0002', null, 'A cannot change household B''s settings, even knowing its id'
);
select throws_ok(
  $$ select public.update_household_settings(current_setting('tests.b')::uuid, 99, 'Nowhere') $$,
  'P0002', null, 'membership is checked before the values'
);
select throws_ok(
  $$ select public.update_household_settings(gen_random_uuid(), 9, 'UTC') $$,
  'P0002', null, 'a household that doesn''t exist gives the same error'
);
select is_empty(
  $$ select household_size, time_zone from public.households
     where id = current_setting('tests.b')::uuid $$,
  'A cannot read household B''s settings'
);

-- Never directly, even in their own household.
select throws_ok(
  $$ update public.households set household_size = 5 $$,
  '42501', null, 'members cannot change the number of people directly'
);
select throws_ok(
  $$ update public.households set time_zone = 'UTC' $$,
  '42501', null, 'members cannot change the time zone directly'
);
reset role;

-- A former member.
delete from public.household_members
where household_id = current_setting('tests.a')::uuid and user_id = tests.uid('a_member');
select tests.authenticate_as('a_member');
select throws_ok(
  $$ select public.update_household_settings(current_setting('tests.a')::uuid, 9, 'UTC') $$,
  'P0002', null, 'a former member cannot change the settings'
);
reset role;

select tests.as_anon();
select throws_ok(
  $$ select public.update_household_settings(current_setting('tests.a')::uuid, 9, 'UTC') $$,
  '42501', null, 'anon cannot run the function'
);
reset role;

select results_eq(
  $$ select household_size, time_zone from public.households
     where id in (current_setting('tests.a')::uuid, current_setting('tests.b')::uuid)
     order by household_size $$,
  $$ values (3, 'America/Vancouver'::text), (4, 'America/Toronto'::text) $$,
  'no refused change altered either household'
);
select ok(
  not has_function_privilege(
    'service_role', 'public.update_household_settings(uuid, integer, text)', 'execute'),
  'service_role cannot run the function'
);

select * from finish();
rollback;
