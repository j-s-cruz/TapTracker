-- Reminder keys (M4a task 2; ADR 0008). Besides adding items, a reminder key can read what its
-- own household's predictions need, as `anon` through running_low_from_token. Add-only keys,
-- including every key made before this, can't.
begin;
select plan(38);

select tests.seed_two_households();
select set_config('tests.a', tests.household_of('a_owner')::text, true);
select set_config('tests.b', tests.household_of('b_owner')::text, true);

-- From the fixture, Milk and the one-off "Candles" are open on A's list, and Coffee on B's.
insert into public.items (household_id, name, hidden_at) values
  (current_setting('tests.a')::uuid, 'Bread', null),
  (current_setting('tests.a')::uuid, 'Rice', null),
  (current_setting('tests.a')::uuid, 'Once', null),
  (current_setting('tests.a')::uuid, 'Never', null),
  (current_setting('tests.a')::uuid, 'Hidden', now()),
  (current_setting('tests.a')::uuid, ' candles ', null),
  (current_setting('tests.b')::uuid, 'Tea', null),
  (current_setting('tests.b')::uuid, 'Rice', null);

-- Bought once a day, going back from yesterday.
insert into public.restock_events (household_id, item_id, bought_at)
select i.household_id, i.id, now() - make_interval(days => d)
from (values
  ('tests.a', 'Bread', 21), ('tests.a', 'Eggs', 2), ('tests.a', 'Rice', 2),
  ('tests.a', 'Once', 1), ('tests.a', 'Hidden', 3), ('tests.a', ' candles ', 3),
  ('tests.a', 'Milk', 3),
  ('tests.b', 'Coffee', 3), ('tests.b', 'Tea', 2), ('tests.b', 'Rice', 5)
) as h(household, name, times)
join public.items i
  on i.household_id = current_setting(h.household)::uuid and i.name = h.name
cross join lateral generate_series(1, h.times) as d;

-- None of these leaves anything out of A's result: two checked-off entries, and B's one-off.
insert into public.list_entries (household_id, item_id, checked_off_at)
select household_id, id, now() from public.items
where household_id = current_setting('tests.a')::uuid and name = 'Rice';
insert into public.list_entries (household_id, text, checked_off_at)
values (current_setting('tests.a')::uuid, 'Bread', now());
insert into public.list_entries (household_id, text)
values (current_setting('tests.b')::uuid, 'Eggs');

update public.households set time_zone = 'America/Toronto', household_size = 4
where id = current_setting('tests.a')::uuid;

-- The item names a key can read, in order. Runs as the caller; rolled back with the test.
create function tests.running_low_names(key text) returns text[]
language plpgsql as $$
begin
  return (
    select coalesce(array_agg(t.item ->> 'name' order by t.n), '{}')
    from jsonb_array_elements(public.running_low_from_token(key) -> 'items')
      with ordinality as t(item, n)
  );
end $$;
grant execute on function tests.running_low_names(text) to anon;

-- Structure -------------------------------------------------------------------------------

select col_not_null('public', 'access_keys', 'can_read_running_low',
  'every key is either add-only or a reminder key');
select col_default_is('public', 'access_keys', 'can_read_running_low', 'false',
  'keys are add-only by default, so every existing key stays add-only');
select is_empty(
  $$ select p from unnest(array['insert', 'update']) as p
     where has_column_privilege('authenticated', 'public.access_keys', 'can_read_running_low', p) $$,
  'signed-in users cannot set what a key can do directly'
);
select ok(
  has_function_privilege('authenticated', 'public.create_reminder_key(text)', 'execute')
  and not has_function_privilege('anon', 'public.create_reminder_key(text)', 'execute')
  and not has_function_privilege('service_role', 'public.create_reminder_key(text)', 'execute'),
  'only signed-in users can create a reminder key'
);
select ok(
  has_function_privilege('anon', 'public.running_low_from_token(text)', 'execute')
  and not has_function_privilege('authenticated', 'public.running_low_from_token(text)', 'execute')
  and not has_function_privilege('service_role', 'public.running_low_from_token(text)', 'execute'),
  'only anon can call running_low_from_token'
);

-- Creating keys ---------------------------------------------------------------------------

select tests.authenticate_as('a_owner');
select set_config('tests.a_add', public.create_access_key('Add only'), true);
select set_config('tests.a_read', public.create_reminder_key('Reminders'), true);
select matches(current_setting('tests.a_read'), '^tt_[A-Za-z0-9_-]{43}$',
  'create_reminder_key returns a normal key');
select results_eq(
  $$ select name, can_read_running_low, household_id from public.access_keys order by name $$,
  $$ values ('Add only'::text, false, current_setting('tests.a')::uuid),
            ('Reminders', true, current_setting('tests.a')::uuid) $$,
  'the owner sees what each key can do, and only the reminder key can read'
);
select throws_ok($$ select public.create_reminder_key('   ') $$, '22023', null,
  'a reminder key needs a name');
select throws_ok(
  $$ update public.access_keys set can_read_running_low = true where name = 'Add only' $$,
  '42501', null, 'an add-only key cannot be upgraded');
reset role;

select is(
  (select key_hash from public.access_keys where name = 'Reminders'),
  encode(sha256(convert_to(current_setting('tests.a_read'), 'UTF8')), 'hex'),
  'a reminder key is stored as a hash'
);

select tests.authenticate_as('a_member');
select is_empty($$ select 1 from public.access_keys $$,
  'another member of the household cannot see the keys');
reset role;

select tests.authenticate_as('b_owner');
select is_empty($$ select 1 from public.access_keys $$, 'household B cannot see A''s keys');
select set_config('tests.b_read', public.create_reminder_key('B reminders'), true);
select throws_ok(
  format('select public.running_low_from_token(%L)', current_setting('tests.a_read')),
  '42501', null, 'a signed-in user cannot read through the function, even with a key');
reset role;

-- Refused keys get nothing, and aren't marked as used --------------------------------------

select tests.as_anon();
select throws_ok(
  format('select public.running_low_from_token(%L)', current_setting('tests.a_add')),
  '42501', 'this access key can only add items', 'an add-only key cannot read');
select throws_ok($$ select public.running_low_from_token('tt_not-a-real-key') $$,
  '28000', null, 'a wrong key is refused');
select throws_ok($$ select public.running_low_from_token(null) $$,
  '28000', null, 'a missing key is refused');
select throws_ok($$ select public.create_reminder_key('Anon') $$,
  '42501', null, 'anon cannot create a reminder key');
reset role;
select is_empty(
  $$ select name from public.access_keys
     where household_id in (current_setting('tests.a')::uuid, current_setting('tests.b')::uuid)
       and last_used_at is not null $$,
  'a refused read does not mark a key as used'
);

-- What a reminder key reads ---------------------------------------------------------------

select set_config('tests.before', concat_ws('/',
  (select count(*) from public.items),
  (select count(*) from public.list_entries),
  (select count(*) from public.restock_events)), true);

select tests.as_anon();
-- Left out: on the list (Milk, and " candles " as the one-off "Candles"), hidden, and bought
-- fewer than 2 times (Once, Never). Checked-off entries and B's one-off don't count.
select is(
  tests.running_low_names(current_setting('tests.a_read')), array['Bread', 'Eggs', 'Rice'],
  'it reads, by name, A''s items bought at least twice that are not hidden or on A''s list'
);
select is(
  (select array_agg(k order by k) from jsonb_object_keys(
    public.running_low_from_token(current_setting('tests.a_read'))) as k),
  array['items', 'time_zone'],
  'it returns only the time zone and the items'
);
select is(
  (select array_agg(distinct k order by k)
   from jsonb_array_elements(
     public.running_low_from_token(current_setting('tests.a_read')) -> 'items') as item
   cross join lateral jsonb_object_keys(item) as k),
  array['name', 'recent_purchases'],
  'each item has only its name and check-off times'
);
select is(
  public.running_low_from_token(current_setting('tests.a_read')) ->> 'time_zone',
  'America/Toronto', 'it returns A''s saved time zone'
);
select is(
  (select array_agg(t.at::timestamptz order by t.n)
   from jsonb_array_elements_text(
     public.running_low_from_token(current_setting('tests.a_read'))
       -> 'items' -> 0 -> 'recent_purchases') with ordinality as t(at, n)),
  (select array_agg(now() - make_interval(days => d) order by d) from generate_series(1, 20) as d),
  'it returns the newest 20 of Bread''s 21 check-offs, newest first'
);
select is(
  jsonb_array_length(public.running_low_from_token(current_setting('tests.a_read'))
    -> 'items' -> 2 -> 'recent_purchases'),
  2, 'A''s Rice has A''s 2 purchases, not B''s 5'
);

-- Household separation, the other way.
select is(
  tests.running_low_names(current_setting('tests.b_read')), array['Rice', 'Tea'],
  'B''s key reads only B''s items (Coffee is on B''s list)'
);
select is(
  jsonb_array_length(public.running_low_from_token(current_setting('tests.b_read'))
    -> 'items' -> 0 -> 'recent_purchases'),
  5, 'B''s Rice has B''s 5 purchases, not A''s 2'
);
select is(
  public.running_low_from_token(current_setting('tests.b_read')) -> 'time_zone',
  'null'::jsonb, 'B has no time zone, and does not get A''s'
);
reset role;

select is(
  concat_ws('/',
    (select count(*) from public.items),
    (select count(*) from public.list_entries),
    (select count(*) from public.restock_events)),
  current_setting('tests.before'),
  'reading adds and removes nothing'
);
select results_eq(
  $$ select name from public.access_keys
     where household_id in (current_setting('tests.a')::uuid, current_setting('tests.b')::uuid)
       and last_used_at is not null
     order by name $$,
  array['B reminders', 'Reminders'],
  'only the keys that read something are marked as used'
);

-- A reminder key can also add, to its own household. The item is then on the list.
select tests.as_anon();
select is(public.add_from_token(current_setting('tests.a_read'), 'rice'),
  'Added Rice to your list', 'a reminder key can still add');
select is(
  tests.running_low_names(current_setting('tests.a_read')), array['Bread', 'Eggs'],
  'an added item is no longer returned'
);
select is(
  tests.running_low_names(current_setting('tests.b_read')), array['Rice', 'Tea'],
  'adding A''s Rice does not change what B reads'
);
reset role;

-- The API's row limit (1,000) can't cut the result short: it's one value, however many items.
insert into public.items (household_id, name)
select current_setting('tests.b')::uuid, 'Bulk ' || n from generate_series(1, 1100) as n;
insert into public.restock_events (household_id, item_id, bought_at)
select i.household_id, i.id, now() - make_interval(days => d)
from public.items i cross join generate_series(1, 2) as d
where i.household_id = current_setting('tests.b')::uuid and i.name like 'Bulk %';

select function_returns('public', 'running_low_from_token', array['text'], 'jsonb',
  'it returns one JSON value, not a row per item');
select tests.as_anon();
select is(
  cardinality(tests.running_low_names(current_setting('tests.b_read'))), 1102,
  'over 1,000 items are all in that one value');
reset role;

-- Keys that stop working ------------------------------------------------------------------

select tests.authenticate_as('a_owner');
select public.revoke_access_key(id) from public.access_keys where name = 'Reminders';
reset role;
select tests.as_anon();
select throws_ok(
  format('select public.running_low_from_token(%L)', current_setting('tests.a_read')),
  '28000', null, 'a revoked reminder key is refused');
reset role;

delete from public.household_members
where household_id = current_setting('tests.b')::uuid and user_id = tests.uid('b_owner');
select tests.as_anon();
select throws_ok(
  format('select public.running_low_from_token(%L)', current_setting('tests.b_read')),
  '28000', null, 'a reminder key is refused once its owner has left the household');

-- The function is the only way in.
select throws_ok($$ select can_read_running_low from public.access_keys $$, '42501', null,
  'anon still cannot read access_keys');
select throws_ok($$ select name from public.item_purchase_history $$, '42501', null,
  'anon still cannot read purchase history');

select * from finish();
rollback;
