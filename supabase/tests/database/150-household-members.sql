-- Household members (M4c task 2; ADR 0010). Members see each other's email addresses, for their
-- own household only. The owner removes members; members leave; the owner can do neither to
-- themselves. Anyone who leaves or is removed gets a new empty household, as at sign-up.
-- Households A and B, in both directions.
begin;
select plan(31);

select tests.seed_two_households();
select tests.create_user('c_new');
select tests.create_user('d_new');
select set_config('tests.a', tests.household_of('a_owner')::text, true);
select set_config('tests.b', tests.household_of('b_owner')::text, true);
select set_config('tests.c_old', tests.household_of('c_new')::text, true);

select is_empty(
  $$ select f from unnest(array[
       'public.household_members_list()',
       'public.remove_household_member(uuid)',
       'public.leave_household()']) as f
     where not has_function_privilege('authenticated', f, 'execute')
        or has_function_privilege('anon', f, 'execute')
        or has_function_privilege('service_role', f, 'execute') $$,
  'only signed-in users can list members, remove a member or leave'
);

-- c_new and d_new join A through invites.
select tests.authenticate_as('a_owner');
select set_config('tests.code_c', public.create_household_invite(), true);
select set_config('tests.code_d', public.create_household_invite(), true);
reset role;
select tests.authenticate_as('c_new');
select public.accept_household_invite(current_setting('tests.code_c'));
reset role;
select tests.authenticate_as('d_new');
select public.accept_household_invite(current_setting('tests.code_d'));
reset role;

-- Everything above happened in one transaction, at one now(): give each member a distinct join
-- time, in the order they joined.
update public.household_members set created_at = now() + case user_id
    when tests.uid('a_owner') then interval '0 minutes'
    when tests.uid('a_member') then interval '1 minute'
    when tests.uid('c_new') then interval '2 minutes'
    when tests.uid('d_new') then interval '3 minutes'
  end
where household_id = current_setting('tests.a')::uuid;

-- c_new's access key and reminder device, in A.
insert into public.access_keys (user_id, household_id, name, key_hash, key_prefix)
values (tests.uid('c_new'), current_setting('tests.a')::uuid, 'c phone', repeat('c', 64), 'cccccccc');
insert into public.push_subscriptions (household_id, user_id, session_id, endpoint, p256dh, auth)
values (current_setting('tests.a')::uuid, tests.uid('c_new'), gen_random_uuid(),
        'https://web.push.apple.com/Qc' || repeat('x', 40), repeat('B', 87), repeat('a', 22));

-- Listing ---------------------------------------------------------------------------------

select tests.authenticate_as('a_owner');
select results_eq(
  $$ select user_id, email, role, is_you from public.household_members_list() $$,
  $$ values (tests.uid('a_owner'), 'a_owner@example.com'::text, 'owner'::text, true),
            (tests.uid('a_member'), 'a_member@example.com', 'member', false),
            (tests.uid('c_new'), 'c_new@example.com', 'member', false),
            (tests.uid('d_new'), 'd_new@example.com', 'member', false) $$,
  'the owner sees every member of A with their email, owner first, then by joining order'
);
reset role;
select tests.authenticate_as('c_new');
select set_eq(
  $$ select email from public.household_members_list() $$,
  array['a_owner@example.com', 'a_member@example.com', 'c_new@example.com', 'd_new@example.com'],
  'a member sees the same people'
);
reset role;
select tests.authenticate_as('b_owner');
select results_eq(
  $$ select user_id, email, role, is_you from public.household_members_list() $$,
  $$ values (tests.uid('b_owner'), 'b_owner@example.com'::text, 'owner'::text, true) $$,
  'household B sees only its own member, none of A''s'
);
reset role;

-- Removing --------------------------------------------------------------------------------

select tests.authenticate_as('b_owner');
select throws_ok(
  format('select public.remove_household_member(%L)', tests.uid('c_new')),
  'P0002', null, 'B''s owner cannot remove a member of A');
reset role;
select tests.authenticate_as('a_owner');
select throws_ok(
  format('select public.remove_household_member(%L)', tests.uid('b_owner')),
  'P0002', null, 'A''s owner cannot remove B''s owner');
reset role;
select tests.authenticate_as('a_member');
select throws_ok(
  format('select public.remove_household_member(%L)', tests.uid('c_new')),
  '42501', null, 'a member cannot remove anyone');
reset role;
select tests.authenticate_as('a_owner');
select throws_ok(
  format('select public.remove_household_member(%L)', tests.uid('a_owner')),
  '22023', null, 'the owner cannot remove themselves');
reset role;
select ok(
  (select count(*) from public.household_members where household_id = current_setting('tests.a')::uuid) = 4
  and (select count(*) from public.household_members where household_id = current_setting('tests.b')::uuid) = 1,
  'refused removals changed no membership'
);

select tests.authenticate_as('a_owner');
select lives_ok(
  format('select public.remove_household_member(%L)', tests.uid('c_new')),
  'the owner removes a member');
select set_eq(
  $$ select email from public.household_members_list() $$,
  array['a_owner@example.com', 'a_member@example.com', 'd_new@example.com'],
  'they are no longer listed');
reset role;

select set_config('tests.c_now', tests.household_of('c_new')::text, true);
select results_eq(
  $$ select household_id, role from public.household_members where user_id = tests.uid('c_new') $$,
  $$ values (current_setting('tests.c_now')::uuid, 'owner'::text) $$,
  'the removed person owns one household, and belongs to no other'
);
select ok(
  current_setting('tests.c_now')::uuid not in
    (current_setting('tests.a')::uuid, current_setting('tests.b')::uuid, current_setting('tests.c_old')::uuid),
  'it is a new household'
);
select is(
  (select name from public.households where id = current_setting('tests.c_now')::uuid),
  'My household', 'named as at sign-up');
select ok(
  (select household_id from public.access_keys where user_id = tests.uid('c_new'))
    = current_setting('tests.c_now')::uuid
  and (select household_id from public.push_subscriptions where user_id = tests.uid('c_new'))
    = current_setting('tests.c_now')::uuid,
  'their access key and reminder device moved with them, out of A'
);

select tests.authenticate_as('c_new');
select is_empty($$ select 1 from public.list_entries $$,
  'the removed person no longer sees A''s list');
select is_empty($$ select 1 from public.household_invites $$,
  'nor A''s invites');
select results_eq(
  $$ select email from public.household_members_list() $$,
  $$ values ('c_new@example.com'::text) $$,
  'nor A''s members');
select throws_ok(
  format('select public.remove_household_member(%L)', tests.uid('d_new')),
  'P0002', null, 'and cannot remove anyone from A');
reset role;

-- Leaving ---------------------------------------------------------------------------------

select tests.authenticate_as('a_owner');
select throws_ok($$ select public.leave_household() $$,
  '42501', null, 'A''s owner cannot leave');
reset role;
select tests.authenticate_as('b_owner');
select throws_ok($$ select public.leave_household() $$,
  '42501', null, 'B''s owner cannot leave');
reset role;

select tests.authenticate_as('d_new');
select lives_ok($$ select public.leave_household() $$, 'a member leaves A');
select is_empty($$ select 1 from public.list_entries $$, 'and no longer sees A''s list');
reset role;
select results_eq(
  $$ select role, household_id not in (current_setting('tests.a')::uuid, current_setting('tests.b')::uuid)
     from public.household_members where user_id = tests.uid('d_new') $$,
  $$ values ('owner'::text, true) $$,
  'they own a new household, and belong to no other'
);
select is(
  (select count(*)::integer from public.list_entries le
   join public.household_members hm on hm.household_id = le.household_id
   where hm.user_id = tests.uid('d_new')),
  0, 'their new household is empty');

-- a_member also has their own sign-up household (see the fixture), so leaving A gives them
-- no second one.
select tests.authenticate_as('a_member');
select lives_ok($$ select public.leave_household() $$, 'a member with another household leaves A');
reset role;
select results_eq(
  $$ select household_id, role from public.household_members where user_id = tests.uid('a_member') $$,
  $$ values (tests.household_of('a_member'), 'owner'::text) $$,
  'they keep only the household they already had'
);

select results_eq(
  $$ select user_id from public.household_members where household_id = current_setting('tests.a')::uuid $$,
  $$ values (tests.uid('a_owner')) $$,
  'A has only its owner left'
);
select results_eq(
  $$ select user_id from public.household_members where household_id = current_setting('tests.b')::uuid $$,
  $$ values (tests.uid('b_owner')) $$,
  'B was never touched'
);
select is(
  (select count(*)::integer from public.list_entries where household_id = current_setting('tests.a')::uuid),
  2, 'A''s list is untouched by people leaving'
);

-- Signed-out visitors can do nothing.
select tests.as_anon();
select throws_ok($$ select * from public.household_members_list() $$,
  '42501', null, 'anon cannot list members');
reset role;

select * from finish();
rollback;
