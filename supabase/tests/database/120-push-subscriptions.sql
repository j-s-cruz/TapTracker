-- Push subscriptions (M4b task 2; ADR 0009). A person turns reminders on for one device, in their
-- first household, tied to the sign-in session they used. They see only whether their own are on,
-- never the push address or keys, and change them only through these functions.
begin;
select plan(39);

select tests.seed_two_households();
select set_config('tests.a', tests.household_of('a_owner')::text, true);
select set_config('tests.b', tests.household_of('b_owner')::text, true);

-- Sign-in sessions, as Supabase Auth would make them.
insert into auth.sessions (id, user_id, created_at, updated_at) values
  ('00000000-0000-4000-8000-0000000000a1', tests.uid('a_owner'), now(), now()),
  ('00000000-0000-4000-8000-0000000000a2', tests.uid('a_owner'), now(), now()),
  ('00000000-0000-4000-8000-0000000000a3', tests.uid('a_member'), now(), now()),
  ('00000000-0000-4000-8000-0000000000b1', tests.uid('b_owner'), now(), now());

-- Act as a signed-in user with a session, as the app does (its token has a session_id claim).
create function tests.sign_in(identifier text, session uuid) returns void
language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object(
    'sub', tests.uid(identifier)::text, 'role', 'authenticated', 'session_id', session::text
  )::text, true);
  perform set_config('role', 'authenticated', true);
end $$;

-- A valid-looking push address and keys: 65 and 16 bytes in base64url.
create function tests.push_address(n text) returns text
language sql immutable as $$ select 'https://web.push.apple.com/Q' || n || repeat('x', 40) $$;
create function tests.save_push(n text) returns uuid
language sql as $$ select public.save_push_subscription(tests.push_address(n), repeat('B', 87), repeat('a', 22)) $$;
grant execute on function tests.push_address(text), tests.save_push(text) to anon, authenticated;

-- Structure -------------------------------------------------------------------------------

select has_table('public', 'push_subscriptions', 'push_subscriptions exists');
select is_empty(
  $$ select privilege_type from information_schema.role_table_grants
     where table_schema = 'public' and table_name = 'push_subscriptions'
       and grantee in ('anon', 'authenticated') and privilege_type <> 'SELECT' $$,
  'nobody writes push_subscriptions directly'
);
select ok(
  not has_column_privilege('authenticated', 'public.push_subscriptions', 'endpoint', 'select')
  and not has_column_privilege('authenticated', 'public.push_subscriptions', 'p256dh', 'select')
  and not has_column_privilege('authenticated', 'public.push_subscriptions', 'auth', 'select')
  and not has_column_privilege('authenticated', 'public.push_subscriptions', 'session_id', 'select'),
  'signed-in users cannot read push addresses, keys or sessions'
);
select is_empty(
  $$ select f from unnest(array[
       'public.save_push_subscription(text, text, text)',
       'public.delete_push_subscription(text)',
       'public.delete_session_push_subscriptions()',
       'public.claim_push_test()']) as f
     where not has_function_privilege('authenticated', f, 'execute')
        or has_function_privilege('anon', f, 'execute')
        or has_function_privilege('service_role', f, 'execute') $$,
  'only signed-in users can save, remove or test subscriptions'
);

-- Saving ----------------------------------------------------------------------------------

select tests.sign_in('a_owner', '00000000-0000-4000-8000-0000000000a1');
select lives_ok($$ select tests.save_push('a1') $$, 'a member turns reminders on');
select results_eq(
  $$ select household_id, user_id from public.push_subscriptions $$,
  $$ values (current_setting('tests.a')::uuid, tests.uid('a_owner')) $$,
  'it is saved in their first household, as them'
);
select lives_ok($$ select tests.save_push('a1') $$, 'saving the same device again is fine');
select is((select count(*)::integer from public.push_subscriptions), 1,
  'and keeps one subscription for it');

select throws_ok(
  $$ select public.save_push_subscription('https://evil.example.com/' || repeat('x', 40), repeat('B', 87), repeat('a', 22)) $$,
  '22023', null, 'a push address that is not Apple''s is refused');
select throws_ok(
  $$ select public.save_push_subscription('http://web.push.apple.com/' || repeat('x', 40), repeat('B', 87), repeat('a', 22)) $$,
  '22023', null, 'a push address without https is refused');
select throws_ok(
  $$ select public.save_push_subscription('https://web.push.apple.com.evil.example/' || repeat('x', 40), repeat('B', 87), repeat('a', 22)) $$,
  '22023', null, 'a look-alike push host is refused');
select throws_ok(
  $$ select public.save_push_subscription(tests.push_address('bad'), 'not a key', repeat('a', 22)) $$,
  '22023', null, 'a malformed key is refused');
select throws_ok(
  $$ insert into public.push_subscriptions (household_id, user_id, session_id, endpoint, p256dh, auth)
     values (current_setting('tests.b')::uuid, tests.uid('a_owner'), gen_random_uuid(),
             tests.push_address('x'), repeat('B', 87), repeat('a', 22)) $$,
  '42501', null, 'subscriptions cannot be inserted directly');
reset role;

-- A token without a session can't save one.
select set_config('request.jwt.claims',
  json_build_object('sub', tests.uid('a_owner')::text, 'role', 'authenticated')::text, true);
set local role authenticated;
select throws_ok($$ select tests.save_push('nosession') $$, '42501', null,
  'saving needs the sign-in session');
reset role;

-- Who sees what ---------------------------------------------------------------------------

select tests.sign_in('a_member', '00000000-0000-4000-8000-0000000000a3');
select tests.save_push('am');
select results_eq(
  $$ select user_id from public.push_subscriptions $$,
  $$ values (tests.uid('a_member')) $$,
  'another member of the household sees only their own'
);
reset role;

select tests.sign_in('b_owner', '00000000-0000-4000-8000-0000000000b1');
select tests.save_push('b1');
select results_eq(
  $$ select household_id from public.push_subscriptions $$,
  $$ values (current_setting('tests.b')::uuid) $$,
  'household B sees only its own'
);
reset role;

select tests.sign_in('a_owner', '00000000-0000-4000-8000-0000000000a1');
select results_eq(
  $$ select household_id, user_id from public.push_subscriptions $$,
  $$ values (current_setting('tests.a')::uuid, tests.uid('a_owner')) $$,
  'A cannot see household B''s or the other member''s subscriptions'
);

-- Removing --------------------------------------------------------------------------------

select lives_ok($$ select public.delete_push_subscription(tests.push_address('b1')) $$,
  'removing someone else''s device does not fail');
select lives_ok($$ select public.delete_push_subscription(tests.push_address('am')) $$,
  'nor does removing another member''s device');
reset role;
select is((select count(*)::integer from public.push_subscriptions), 3,
  'but nothing was removed: those belong to others');

select tests.sign_in('a_owner', '00000000-0000-4000-8000-0000000000a1');
select lives_ok($$ select public.delete_push_subscription(tests.push_address('a1')) $$,
  'a person turns their own reminders off');
select is_empty($$ select 1 from public.push_subscriptions $$, 'and it is gone');
reset role;

-- Sign-out removes only that session's devices.
select tests.sign_in('a_owner', '00000000-0000-4000-8000-0000000000a1');
select tests.save_push('a1');
reset role;
select tests.sign_in('a_owner', '00000000-0000-4000-8000-0000000000a2');
select tests.save_push('a2');
select lives_ok($$ select public.delete_session_push_subscriptions() $$,
  'signing out removes this session''s subscriptions');
reset role;
select results_eq(
  $$ select endpoint from public.push_subscriptions where user_id = tests.uid('a_owner') $$,
  $$ values (tests.push_address('a1')) $$,
  'and keeps their other session''s device'
);
select is((select count(*)::integer from public.push_subscriptions), 3,
  'and everyone else''s');

-- A device that changes hands goes to the person who turned reminders on last.
select tests.sign_in('b_owner', '00000000-0000-4000-8000-0000000000b1');
select tests.save_push('a1');
reset role;
select results_eq(
  $$ select household_id, user_id from public.push_subscriptions where endpoint = tests.push_address('a1') $$,
  $$ values (current_setting('tests.b')::uuid, tests.uid('b_owner')) $$,
  'saving a device again moves it to the new person and their household'
);
select is((select count(*)::integer from public.push_subscriptions where endpoint = tests.push_address('a1')), 1,
  'without a copy left for the old person');

-- Test notifications ----------------------------------------------------------------------

select tests.sign_in('a_member', '00000000-0000-4000-8000-0000000000a3');
select results_eq(
  $$ select endpoint from public.claim_push_test() $$,
  $$ values (tests.push_address('am')) $$,
  'a test goes only to the person''s own devices'
);
select throws_ok($$ select * from public.claim_push_test() $$, 'P0001', null,
  'a second test within a minute is refused');
reset role;
update public.push_subscriptions set last_test_at = now() - interval '61 seconds'
where user_id = tests.uid('a_member');
select tests.sign_in('a_member', '00000000-0000-4000-8000-0000000000a3');
select is((select count(*)::integer from public.claim_push_test()), 1, 'a minute later it works');
reset role;

-- A device whose session has ended, or whose person left, gets no test.
delete from auth.sessions where id = '00000000-0000-4000-8000-0000000000a3';
update public.push_subscriptions set last_test_at = null where user_id = tests.uid('a_member');
select tests.sign_in('a_member', '00000000-0000-4000-8000-0000000000a3');
select is_empty($$ select * from public.claim_push_test() $$,
  'a device whose session ended gets no test');
reset role;

select tests.sign_in('b_owner', '00000000-0000-4000-8000-0000000000b1');
select is((select count(*)::integer from public.claim_push_test()), 2,
  'both of B''s devices get a test, including the one moved from A');
reset role;
delete from public.household_members
where household_id = current_setting('tests.b')::uuid and user_id = tests.uid('b_owner');
update public.push_subscriptions set last_test_at = null where user_id = tests.uid('b_owner');
select tests.sign_in('b_owner', '00000000-0000-4000-8000-0000000000b1');
select is_empty($$ select * from public.claim_push_test() $$,
  'a device whose person left the household gets no test');
select throws_ok($$ select tests.save_push('b2') $$, 'P0002', null,
  'someone with no household cannot turn reminders on');
reset role;

-- Deleting a person deletes their subscriptions.
delete from auth.users where id = tests.uid('a_member');
select is((select count(*)::integer from public.push_subscriptions where user_id = tests.uid('a_member')), 0,
  'deleting a person deletes their subscriptions');

-- Signed-out visitors -----------------------------------------------------------------------

select tests.as_anon();
select throws_ok($$ select id from public.push_subscriptions $$, '42501', null,
  'anon cannot read push_subscriptions');
select throws_ok($$ select tests.save_push('anon') $$, '42501', null,
  'anon cannot save a subscription');
select throws_ok($$ select public.delete_session_push_subscriptions() $$, '42501', null,
  'anon cannot remove subscriptions');
select throws_ok($$ select * from public.claim_push_test() $$, '42501', null,
  'anon cannot claim a test');
reset role;

select * from finish();
rollback;
