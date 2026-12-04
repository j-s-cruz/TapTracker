-- "Added to your list" notifications (M4c task 4; ADR 0011). A trigger queues each new open list
-- entry; undoing a check-off doesn't. The job claims queued entries older than about 45 seconds,
-- once, with its job key, and gets for each device of the other members (reminders on, "added"
-- setting on) the names to send. Households A and B, in both directions.
begin;
select plan(41);

-- Start from an empty queue, so rows from local use don't count or get claimed here. Rolled back
-- with the rest of the test.
delete from public.added_notifications;

select tests.seed_two_households();
select tests.create_user('b_member');
select set_config('tests.a', tests.household_of('a_owner')::text, true);
select set_config('tests.b', tests.household_of('b_owner')::text, true);
select set_config('tests.key', 'tt-test-job-key-0123456789abcdef', true);
insert into public.household_members (household_id, user_id, role)
values (current_setting('tests.b')::uuid, tests.uid('b_member'), 'member');
select vault.create_secret(
  encode(sha256(convert_to(current_setting('tests.key'), 'UTF8')), 'hex'), 'reminder_job_key_hash');

-- Devices. a_owner's old session has ended; one of a_member's devices has "added" turned off.
insert into auth.sessions (id, user_id, created_at, updated_at) values
  ('00000000-0000-4000-8000-0000000000a1', tests.uid('a_owner'), now(), now()),
  ('00000000-0000-4000-8000-0000000000a3', tests.uid('a_member'), now(), now()),
  ('00000000-0000-4000-8000-0000000000b1', tests.uid('b_owner'), now(), now()),
  ('00000000-0000-4000-8000-0000000000b2', tests.uid('b_member'), now(), now());
insert into public.push_subscriptions (household_id, user_id, session_id, endpoint, p256dh, auth, notify_added) values
  (current_setting('tests.a')::uuid, tests.uid('a_owner'), '00000000-0000-4000-8000-0000000000a1',
   'https://web.push.apple.com/QA-owner', repeat('B', 87), repeat('a', 22), true),
  (current_setting('tests.a')::uuid, tests.uid('a_owner'), '00000000-0000-4000-8000-0000000000a0',
   'https://web.push.apple.com/QA-old-session', repeat('B', 87), repeat('a', 22), true),
  (current_setting('tests.a')::uuid, tests.uid('a_member'), '00000000-0000-4000-8000-0000000000a3',
   'https://web.push.apple.com/QA-member', repeat('B', 87), repeat('a', 22), true),
  (current_setting('tests.a')::uuid, tests.uid('a_member'), '00000000-0000-4000-8000-0000000000a3',
   'https://web.push.apple.com/QA-member-off', repeat('B', 87), repeat('a', 22), false),
  (current_setting('tests.b')::uuid, tests.uid('b_owner'), '00000000-0000-4000-8000-0000000000b1',
   'https://web.push.apple.com/QB-owner', repeat('B', 87), repeat('a', 22), true),
  (current_setting('tests.b')::uuid, tests.uid('b_member'), '00000000-0000-4000-8000-0000000000b2',
   'https://web.push.apple.com/QB-member', repeat('B', 87), repeat('a', 22), true);
select set_config('tests.member_sub',
  (select id::text from public.push_subscriptions where endpoint like '%QA-member'), true);

-- Structure -------------------------------------------------------------------------------

select has_table('public', 'added_notifications', 'added_notifications exists');
select columns_are('public', 'added_notifications',
  array['id', 'household_id', 'list_entry_id', 'created_by', 'created_at', 'claimed_at'],
  'added_notifications has the ADR 0011 columns');
select is_empty(
  $$ select privilege_type from information_schema.role_table_grants
     where table_schema = 'public' and table_name = 'added_notifications'
       and grantee in ('anon', 'authenticated') and privilege_type <> 'SELECT' $$,
  'nobody writes added_notifications directly'
);
select ok(
  has_function_privilege('anon', 'public.claim_added_notifications(text)', 'execute')
  and not has_function_privilege('authenticated', 'public.claim_added_notifications(text)', 'execute')
  and not has_function_privilege('service_role', 'public.claim_added_notifications(text)', 'execute'),
  'only anon, with the job key, can claim'
);
select ok(
  has_function_privilege('authenticated', 'public.set_push_notify_added(uuid, boolean)', 'execute')
  and not has_function_privilege('anon', 'public.set_push_notify_added(uuid, boolean)', 'execute'),
  'only signed-in people can change the setting'
);
select col_default_is('public', 'push_subscriptions', 'notify_added', 'true',
  '"added" notifications are on by default');
select ok(
  has_column_privilege('authenticated', 'public.push_subscriptions', 'notify_added', 'select')
  and not has_column_privilege('authenticated', 'public.push_subscriptions', 'notify_added', 'update'),
  'people read the setting of their devices, and change it only through the function'
);

-- Queueing --------------------------------------------------------------------------------

select is(
  (select count(*)::integer from public.added_notifications),
  3, 'the fixture''s three open entries were queued, by the trigger'
);
delete from public.added_notifications;

select tests.authenticate_as('a_owner');
insert into public.list_entries (household_id, item_id)
select household_id, id from public.items where name = 'Eggs';
reset role;
select tests.authenticate_as('a_member');
insert into public.list_entries (household_id, text) values (current_setting('tests.a')::uuid, 'Batteries');
insert into public.list_entries (household_id, text) values (current_setting('tests.a')::uuid, 'Juice');
insert into public.list_entries (household_id, text) values (current_setting('tests.a')::uuid, 'Soap');
reset role;
select tests.authenticate_as('b_owner');
insert into public.list_entries (household_id, text) values (current_setting('tests.b')::uuid, 'Tea');
reset role;

select results_eq(
  $$ select coalesce(le.text, i.name), q.household_id, q.created_by, q.claimed_at
     from public.added_notifications q
     join public.list_entries le on le.id = q.list_entry_id
     left join public.items i on i.id = le.item_id
     order by 1 $$,
  $$ values ('Batteries'::text, current_setting('tests.a')::uuid, tests.uid('a_member'), null::timestamptz),
            ('Eggs', current_setting('tests.a')::uuid, tests.uid('a_owner'), null),
            ('Juice', current_setting('tests.a')::uuid, tests.uid('a_member'), null),
            ('Soap', current_setting('tests.a')::uuid, tests.uid('a_member'), null),
            ('Tea', current_setting('tests.b')::uuid, tests.uid('b_owner'), null) $$,
  'each new entry is queued in its own household, with who added it'
);

insert into public.list_entries (household_id, text, checked_off_at)
values (current_setting('tests.a')::uuid, 'Bought already', now());
select is(
  (select count(*)::integer from public.added_notifications q
   join public.list_entries le on le.id = q.list_entry_id where le.text = 'Bought already'),
  0, 'an entry inserted already checked off is not queued'
);

-- Checking off and undoing it is an update: nothing new is queued.
select tests.authenticate_as('a_owner');
select public.check_off_list_entry((select id from public.list_entries where text = 'Batteries'));
select public.uncheck_list_entry((select id from public.list_entries where text = 'Batteries'));
reset role;
select is((select count(*)::integer from public.added_notifications), 5,
  'undoing a check-off queues nothing');

-- Juice is bought and Soap removed before anything is sent.
select tests.authenticate_as('a_member');
select public.check_off_list_entry((select id from public.list_entries where text = 'Juice'));
delete from public.list_entries where text = 'Soap';
reset role;
select is((select count(*)::integer from public.added_notifications), 4,
  'a removed entry leaves the queue with it');

-- Who sees the queue ----------------------------------------------------------------------

select tests.authenticate_as('a_member');
select is((select count(*)::integer from public.added_notifications), 3,
  'a member of A sees A''s queued entries');
select is((select count(*)::integer from public.added_notifications
           where household_id = current_setting('tests.b')::uuid), 0,
  'and none of B''s');
select throws_ok(
  $$ update public.added_notifications set claimed_at = now() $$,
  '42501', null, 'members cannot claim entries themselves');
select throws_ok(
  $$ delete from public.added_notifications $$,
  '42501', null, 'members cannot delete queued entries');
select throws_ok(
  $$ insert into public.added_notifications (household_id, list_entry_id)
     select household_id, id from public.list_entries limit 1 $$,
  '42501', null, 'members cannot queue entries themselves');
reset role;
select tests.authenticate_as('b_owner');
select is((select count(*)::integer from public.added_notifications), 1,
  'a member of B sees only B''s queued entry');
select is((select count(*)::integer from public.added_notifications
           where household_id = current_setting('tests.a')::uuid), 0,
  'and none of A''s');
reset role;
select tests.as_anon();
select throws_ok($$ select 1 from public.added_notifications $$, '42501', null,
  'anon cannot read the queue');
reset role;

-- Claiming --------------------------------------------------------------------------------

select tests.as_anon();
select throws_ok($$ select public.claim_added_notifications('tt-wrong-key') $$, '28000', null,
  'a wrong key is refused');
select throws_ok($$ select public.claim_added_notifications(null) $$, '28000', null,
  'a missing key is refused');
select is(public.claim_added_notifications(current_setting('tests.key')), '[]'::jsonb,
  'entries less than 45 seconds old are not claimed yet');
reset role;
select is((select count(*)::integer from public.added_notifications where claimed_at is not null), 0,
  'and stay queued');

-- A minute passes.
update public.added_notifications set created_at = created_at - interval '60 seconds';

select tests.as_anon();
select set_config('tests.claimed', public.claim_added_notifications(current_setting('tests.key'))::text, true);
reset role;

select set_eq(
  $$ select d ->> 'endpoint' from jsonb_array_elements(current_setting('tests.claimed')::jsonb) d $$,
  array['https://web.push.apple.com/QA-owner', 'https://web.push.apple.com/QA-member',
        'https://web.push.apple.com/QB-member'],
  'only the other members'' usable devices with the setting on get a notification'
);
select is(
  (select d -> 'names' from jsonb_array_elements(current_setting('tests.claimed')::jsonb) d
   where d ->> 'endpoint' like '%QA-owner'),
  '["Batteries"]'::jsonb,
  'A''s owner hears of the member''s open one-off, not their own Eggs, nor bought or removed ones'
);
select is(
  (select d -> 'names' from jsonb_array_elements(current_setting('tests.claimed')::jsonb) d
   where d ->> 'endpoint' like '%QA-member'),
  '["Eggs"]'::jsonb,
  'A''s member hears of the owner''s Eggs, by its item name'
);
select is(
  (select d -> 'names' from jsonb_array_elements(current_setting('tests.claimed')::jsonb) d
   where d ->> 'endpoint' like '%QB-member'),
  '["Tea"]'::jsonb,
  'B''s member hears of B''s Tea, and nothing of A''s'
);
select ok(
  not exists (
    select 1 from jsonb_array_elements(current_setting('tests.claimed')::jsonb) d
    where d ->> 'endpoint' like '%QA-%' and d -> 'names' ? 'Tea'
  ),
  'no device of A hears of B''s Tea'
);
select ok(
  (select bool_and(d ? 'subscription_id' and d ? 'p256dh' and d ? 'auth')
   from jsonb_array_elements(current_setting('tests.claimed')::jsonb) d),
  'each device comes with what sending needs'
);
select is(
  (select count(*)::integer from public.added_notifications where claimed_at is null), 0,
  'everything old enough is claimed, sent or not'
);

select tests.as_anon();
select is(public.claim_added_notifications(current_setting('tests.key')), '[]'::jsonb,
  'claiming again sends nothing twice');
reset role;

-- Someone with no one else to tell: B's owner adds, but B's member has turned "added" off.
update public.push_subscriptions set notify_added = false where endpoint like '%QB-member';
select tests.authenticate_as('b_owner');
insert into public.list_entries (household_id, text) values (current_setting('tests.b')::uuid, 'Rice');
reset role;
update public.added_notifications set created_at = created_at - interval '60 seconds' where claimed_at is null;
select tests.as_anon();
select is(public.claim_added_notifications(current_setting('tests.key')), '[]'::jsonb,
  'nobody to tell means no notification');
reset role;
select is((select count(*)::integer from public.added_notifications where claimed_at is null), 0,
  'and the entry is still claimed, so it is never sent later');

-- Old queue rows are forgotten.
update public.added_notifications set created_at = now() - interval '2 days';
select tests.authenticate_as('a_owner');
insert into public.list_entries (household_id, text) values (current_setting('tests.a')::uuid, 'Flour');
reset role;
update public.added_notifications set created_at = now() - interval '25 hours'
where list_entry_id = (select id from public.list_entries where text = 'Flour');
select tests.as_anon();
select is(public.claim_added_notifications(current_setting('tests.key')), '[]'::jsonb,
  'an entry queued over a day ago is too late to announce');
reset role;
select is((select count(*)::integer from public.added_notifications), 0,
  'queue rows over a day old are deleted');

-- The setting ------------------------------------------------------------------------------

select tests.authenticate_as('a_owner');
select throws_ok(
  format('select public.set_push_notify_added(%L, false)', current_setting('tests.member_sub')),
  'P0002', null, 'another member cannot change someone''s device');
reset role;
select tests.authenticate_as('b_owner');
select throws_ok(
  format('select public.set_push_notify_added(%L, false)', current_setting('tests.member_sub')),
  'P0002', null, 'another household cannot change it either');
reset role;
select tests.authenticate_as('a_member');
select lives_ok(
  format('select public.set_push_notify_added(%L, false)', current_setting('tests.member_sub')),
  'the device''s owner turns "added" off');
select is(
  (select notify_added from public.push_subscriptions where id = current_setting('tests.member_sub')::uuid),
  false, 'and reads it back');
reset role;

-- A device that moves to another person starts with "added" on, as when reminders are turned on.
insert into auth.sessions (id, user_id, created_at, updated_at) values
  ('00000000-0000-4000-8000-0000000000a9', tests.uid('a_owner'), now(), now());
select set_config('request.jwt.claims', json_build_object(
  'sub', tests.uid('a_owner')::text, 'role', 'authenticated',
  'session_id', '00000000-0000-4000-8000-0000000000a9')::text, true);
set local role authenticated;
select public.save_push_subscription('https://web.push.apple.com/QA-member', repeat('B', 87), repeat('a', 22));
reset role;
select results_eq(
  $$ select user_id, notify_added from public.push_subscriptions where endpoint like '%QA-member' $$,
  $$ values (tests.uid('a_owner'), true) $$,
  'a device saved by someone new has "added" on again'
);

select * from finish();
rollback;
