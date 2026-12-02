-- The reminder job (M4b task 2; ADR 0009). It calls three functions as `anon` with a job key,
-- checked against a hash in Vault. They list households with reminders, claim one household's
-- day (once) and return only that household's data and devices, and record the result.
begin;
select plan(36);

select tests.seed_two_households();
select set_config('tests.a', tests.household_of('a_owner')::text, true);
select set_config('tests.b', tests.household_of('b_owner')::text, true);
select set_config('tests.c', tests.household_of('a_member')::text, true);
select set_config('tests.key', 'tt-test-job-key-0123456789abcdef', true);
select set_config('tests.today', (now() at time zone 'UTC')::date::text, true);

update public.households set time_zone = 'America/Toronto' where id = current_setting('tests.a')::uuid;
update public.households set time_zone = 'America/Vancouver' where id = current_setting('tests.b')::uuid;

-- From the fixture: Milk and the one-off "Candles" are open on A's list, Coffee on B's.
insert into public.items (household_id, name, hidden_at) values
  (current_setting('tests.a')::uuid, 'Bread', null),
  (current_setting('tests.a')::uuid, 'Hidden', now()),
  (current_setting('tests.b')::uuid, 'Tea', null);
insert into public.restock_events (household_id, item_id, bought_at)
select i.household_id, i.id, now() - make_interval(days => d)
from (values ('tests.a', 'Milk', 3), ('tests.a', 'Bread', 2), ('tests.a', 'Eggs', 1),
             ('tests.a', 'Hidden', 3), ('tests.b', 'Tea', 2), ('tests.b', 'Coffee', 3)) as h(household, name, times)
join public.items i on i.household_id = current_setting(h.household)::uuid and i.name = h.name
cross join lateral generate_series(1, h.times) as d;

-- Sessions and subscriptions, as the app would leave them. a_owner's old session has ended.
insert into auth.sessions (id, user_id, created_at, updated_at) values
  ('00000000-0000-4000-8000-0000000000a1', tests.uid('a_owner'), now(), now()),
  ('00000000-0000-4000-8000-0000000000a3', tests.uid('a_member'), now(), now()),
  ('00000000-0000-4000-8000-0000000000b1', tests.uid('b_owner'), now(), now());
insert into public.push_subscriptions (household_id, user_id, session_id, endpoint, p256dh, auth) values
  (current_setting('tests.a')::uuid, tests.uid('a_owner'), '00000000-0000-4000-8000-0000000000a1',
   'https://web.push.apple.com/QA-owner', repeat('B', 87), repeat('a', 22)),
  (current_setting('tests.a')::uuid, tests.uid('a_owner'), '00000000-0000-4000-8000-0000000000a0',
   'https://web.push.apple.com/QA-old-session', repeat('B', 87), repeat('a', 22)),
  (current_setting('tests.a')::uuid, tests.uid('a_member'), '00000000-0000-4000-8000-0000000000a3',
   'https://web.push.apple.com/QA-member', repeat('B', 87), repeat('a', 22)),
  (current_setting('tests.c')::uuid, tests.uid('a_member'), '00000000-0000-4000-8000-0000000000a3',
   'https://web.push.apple.com/QC-no-time-zone', repeat('B', 87), repeat('a', 22)),
  (current_setting('tests.b')::uuid, tests.uid('b_owner'), '00000000-0000-4000-8000-0000000000b1',
   'https://web.push.apple.com/QB-owner', repeat('B', 87), repeat('a', 22));
select set_config('tests.member_sub',
  (select id::text from public.push_subscriptions where endpoint like '%QA-member'), true);
select set_config('tests.b_sub',
  (select id::text from public.push_subscriptions where endpoint like '%QB-owner'), true);

-- An old run of A's, from before the 30 days kept.
insert into public.reminder_runs (household_id, local_day, outcome, finished_at)
values (current_setting('tests.a')::uuid, current_setting('tests.today')::date - 40, 'nothing', now());

-- Structure -------------------------------------------------------------------------------

select has_table('public', 'reminder_runs', 'reminder_runs exists');
select is_empty(
  $$ select privilege_type from information_schema.role_table_grants
     where table_schema = 'public' and table_name = 'reminder_runs'
       and grantee in ('anon', 'authenticated') and privilege_type <> 'SELECT' $$,
  'nobody writes reminder_runs directly'
);
select is_empty(
  $$ select f from unnest(array[
       'public.reminder_households(text)',
       'public.claim_reminder(text, uuid, date)',
       'public.finish_reminder(text, uuid, text, integer, integer, uuid[])']) as f
     where not has_function_privilege('anon', f, 'execute')
        or has_function_privilege('authenticated', f, 'execute')
        or has_function_privilege('service_role', f, 'execute') $$,
  'only anon (the job) can call the job functions'
);

-- The key ---------------------------------------------------------------------------------

select tests.as_anon();
select throws_ok(
  format('select public.reminder_households(%L)', current_setting('tests.key')),
  '28000', null, 'with no hash in Vault, every key is refused');
reset role;

select vault.create_secret(
  encode(sha256(convert_to(current_setting('tests.key'), 'UTF8')), 'hex'), 'reminder_job_key_hash');

select tests.as_anon();
select throws_ok($$ select public.reminder_households('tt-wrong-key') $$, '28000', null,
  'a wrong key is refused');
select throws_ok($$ select public.reminder_households(null) $$, '28000', null,
  'a missing key is refused');
select throws_ok(
  format('select public.claim_reminder(%L, %L, %L)', 'tt-wrong-key', current_setting('tests.a'), current_setting('tests.today')),
  '28000', null, 'claiming with a wrong key is refused');
select throws_ok(
  format('select public.finish_reminder(%L, gen_random_uuid(), %L, 0, 0, %L)', 'tt-wrong-key', 'nothing', '{}'),
  '28000', null, 'finishing with a wrong key is refused');
select throws_ok($$ select secret from vault.decrypted_secrets $$, '42501', null,
  'anon cannot read Vault');

-- Listing households ----------------------------------------------------------------------

select is(
  (select array_agg(h ->> 'household_id' order by h ->> 'time_zone')
   from jsonb_array_elements(public.reminder_households(current_setting('tests.key'))) as h),
  array[current_setting('tests.a'), current_setting('tests.b')],
  'it lists households with a usable subscription and a time zone, not one without a time zone'
);
select is(
  (select array_agg(h ->> 'time_zone' order by h ->> 'time_zone')
   from jsonb_array_elements(public.reminder_households(current_setting('tests.key'))) as h),
  array['America/Toronto', 'America/Vancouver'],
  'with each one''s own time zone'
);
select is(
  (select array_agg(distinct k order by k)
   from jsonb_array_elements(public.reminder_households(current_setting('tests.key'))) as h
   cross join lateral jsonb_object_keys(h) as k),
  array['household_id', 'time_zone'],
  'and nothing else'
);

-- Claiming A's day --------------------------------------------------------------------------

select set_config('tests.claim_a',
  public.claim_reminder(current_setting('tests.key'), current_setting('tests.a')::uuid, current_setting('tests.today')::date)::text,
  true);
select isnt(current_setting('tests.claim_a')::jsonb ->> 'run_id', null, 'A''s day is claimed');
select is(
  (select array_agg(k order by k) from jsonb_object_keys(current_setting('tests.claim_a')::jsonb) as k),
  array['items', 'open_entries', 'run_id', 'subscriptions', 'time_zone'],
  'the claim has only what the reminder needs'
);
select is(current_setting('tests.claim_a')::jsonb ->> 'time_zone', 'America/Toronto', 'with A''s time zone');
select is(
  (select array_agg(i ->> 'name' order by i ->> 'name')
   from jsonb_array_elements(current_setting('tests.claim_a')::jsonb -> 'items') as i),
  array['Bread', 'Milk'],
  'A''s items bought at least twice and not hidden, and none of B''s'
);
select is(
  (select array_agg(distinct k order by k)
   from jsonb_array_elements(current_setting('tests.claim_a')::jsonb -> 'items') as i
   cross join lateral jsonb_object_keys(i) as k),
  array['item_id', 'name', 'recent_purchases'],
  'each item has its id, name and check-off times only'
);
select is(
  (select array_agg(coalesce(e ->> 'text', 'item') order by coalesce(e ->> 'text', 'item'))
   from jsonb_array_elements(current_setting('tests.claim_a')::jsonb -> 'open_entries') as e),
  array['Candles', 'item'],
  'A''s open list: Milk and the one-off Candles, not B''s Coffee'
);
select is(
  (select array_agg(s ->> 'endpoint' order by s ->> 'endpoint')
   from jsonb_array_elements(current_setting('tests.claim_a')::jsonb -> 'subscriptions') as s),
  array['https://web.push.apple.com/QA-member', 'https://web.push.apple.com/QA-owner'],
  'A''s devices with a live session: not the ended session, B''s or the other household''s'
);
select is(
  (select array_agg(distinct k order by k)
   from jsonb_array_elements(current_setting('tests.claim_a')::jsonb -> 'subscriptions') as s
   cross join lateral jsonb_object_keys(s) as k),
  array['auth', 'endpoint', 'id', 'p256dh'],
  'each device has only what sending needs'
);

select is(
  public.claim_reminder(current_setting('tests.key'), current_setting('tests.a')::uuid, current_setting('tests.today')::date),
  null, 'claiming A''s day again gives nothing, so nothing is sent twice'
);
select throws_ok(
  format('select public.claim_reminder(%L, %L, %L)', current_setting('tests.key'), current_setting('tests.a'),
         current_setting('tests.today')::date - 5),
  '22023', null, 'a day far from today is refused');
select throws_ok(
  format('select public.claim_reminder(%L, %L, %L)', current_setting('tests.key'), current_setting('tests.c'),
         current_setting('tests.today')),
  'P0002', null, 'a household without a time zone cannot be claimed');

-- B's day is separate, with only B's data.
select set_config('tests.claim_b',
  public.claim_reminder(current_setting('tests.key'), current_setting('tests.b')::uuid, current_setting('tests.today')::date)::text,
  true);
select is(
  (select array_agg(i ->> 'name' order by i ->> 'name')
   from jsonb_array_elements(current_setting('tests.claim_b')::jsonb -> 'items') as i),
  array['Coffee', 'Tea'],
  'B''s claim has only B''s items'
);
select is(
  (select array_agg(s ->> 'endpoint') from jsonb_array_elements(current_setting('tests.claim_b')::jsonb -> 'subscriptions') as s),
  array['https://web.push.apple.com/QB-owner'],
  'and only B''s device'
);
reset role;

select is(
  (select count(*)::integer from public.reminder_runs
   where household_id = current_setting('tests.a')::uuid and local_day < current_setting('tests.today')::date - 30),
  0, 'claiming removes runs older than 30 days'
);

-- Finishing -------------------------------------------------------------------------------

select tests.as_anon();
select throws_ok(
  format('select public.finish_reminder(%L, %L, %L, 1, 0, %L)', current_setting('tests.key'),
         current_setting('tests.claim_a')::jsonb ->> 'run_id', 'maybe', '{}'),
  '22023', null, 'an unknown outcome is refused');
-- Apple said both A's member device and, wrongly, B's device are gone.
select lives_ok(
  format('select public.finish_reminder(%L, %L, %L, 1, 1, array[%L, %L]::uuid[])', current_setting('tests.key'),
         current_setting('tests.claim_a')::jsonb ->> 'run_id', 'sent',
         current_setting('tests.member_sub'), current_setting('tests.b_sub')),
  'A''s run is recorded');
reset role;

select results_eq(
  $$ select outcome, sent, failed, finished_at is not null from public.reminder_runs
     where id = (current_setting('tests.claim_a')::jsonb ->> 'run_id')::uuid $$,
  $$ values ('sent'::text, 1, 1, true) $$,
  'with its outcome and counts'
);
select is_empty(
  $$ select 1 from public.push_subscriptions where id = current_setting('tests.member_sub')::uuid $$,
  'a gone device of that household is removed'
);
select isnt_empty(
  $$ select 1 from public.push_subscriptions where id = current_setting('tests.b_sub')::uuid $$,
  'but another household''s device is not, whatever the job says'
);

select tests.as_anon();
select public.finish_reminder(current_setting('tests.key'),
  (current_setting('tests.claim_a')::jsonb ->> 'run_id')::uuid, 'failed', 0, 9, '{}');
reset role;
select is(
  (select outcome from public.reminder_runs where id = (current_setting('tests.claim_a')::jsonb ->> 'run_id')::uuid),
  'sent', 'a finished run cannot be changed'
);

-- Who sees the runs -------------------------------------------------------------------------

select tests.authenticate_as('a_owner');
select results_eq(
  $$ select household_id, local_day from public.reminder_runs $$,
  $$ values (current_setting('tests.a')::uuid, current_setting('tests.today')::date) $$,
  'a member sees only their household''s runs'
);
reset role;
select tests.authenticate_as('b_owner');
select results_eq(
  $$ select household_id from public.reminder_runs $$,
  $$ values (current_setting('tests.b')::uuid) $$,
  'household B sees only its own'
);
reset role;
select tests.as_anon();
select throws_ok($$ select id from public.reminder_runs $$, '42501', null, 'anon cannot read runs');
reset role;

-- People who left -------------------------------------------------------------------------

delete from public.household_members
where household_id = current_setting('tests.b')::uuid and user_id = tests.uid('b_owner');
select tests.as_anon();
select is(
  (select array_agg(h ->> 'household_id')
   from jsonb_array_elements(public.reminder_households(current_setting('tests.key'))) as h),
  array[current_setting('tests.a')],
  'a household is no longer listed once its only subscriber has left'
);
reset role;

select * from finish();
rollback;
