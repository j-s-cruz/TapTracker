-- Access keys for iOS Shortcuts (M2 task 1; ADR 0005). A key is created and revoked by its
-- signed-in owner, read only by them (never its hash), and used by Shortcuts as `anon` through
-- add_from_token, which can only add to the key's own household's list.
begin;
select plan(38);

select tests.seed_two_households();

-- Structure -------------------------------------------------------------------------------

select has_table('public', 'access_keys', 'access_keys exists');
select columns_are('public', 'access_keys',
  array['id', 'user_id', 'household_id', 'name', 'key_hash', 'key_prefix',
        'created_at', 'last_used_at', 'revoked_at', 'can_read_running_low'],
  'access_keys has the ADR 0005 columns, and ADR 0008''s can_read_running_low');
select is_empty(
  $$ select privilege_type from information_schema.role_table_grants
     where table_schema = 'public' and table_name = 'access_keys'
       and grantee in ('anon', 'authenticated') and privilege_type <> 'SELECT' $$,
  'nobody writes access_keys directly'
);
select ok(
  not has_column_privilege('authenticated', 'public.access_keys', 'key_hash', 'select'),
  'signed-in users cannot read key hashes'
);
select ok(
  has_function_privilege('anon', 'public.add_from_token(text, text)', 'execute'),
  'anon can call add_from_token'
);
select ok(
  not has_function_privilege('anon', 'public.create_access_key(text)', 'execute')
  and not has_function_privilege('anon', 'public.revoke_access_key(uuid)', 'execute'),
  'anon cannot create or revoke keys'
);

-- Creating keys ---------------------------------------------------------------------------

select tests.authenticate_as('a_owner');
select set_config('tests.key_a', public.create_access_key('iPhone'), true);
select matches(current_setting('tests.key_a'), '^tt_[A-Za-z0-9_-]{43}$',
  'create_access_key returns tt_ plus 43 base64url characters');
select isnt(public.create_access_key('iPad'), current_setting('tests.key_a'),
  'every key is different');
select throws_ok($$ select public.create_access_key('   ') $$, '22023', null,
  'a key needs a name');

select results_eq(
  $$ select name, key_prefix, user_id, household_id, last_used_at, revoked_at
     from public.access_keys where name = 'iPhone' $$,
  $$ values ('iPhone'::text, substr(current_setting('tests.key_a'), 4, 8),
            tests.uid('a_owner'), tests.household_of('a_owner'),
            null::timestamptz, null::timestamptz) $$,
  'the owner sees their key: name, prefix, household, never used'
);

reset role;
select set_config('tests.key_a_id', (select id from public.access_keys where name = 'iPhone')::text, true);
select is(
  (select key_hash from public.access_keys where name = 'iPhone'),
  encode(sha256(convert_to(current_setting('tests.key_a'), 'UTF8')), 'hex'),
  'only the SHA-256 hash of the key is stored'
);
select is_empty(
  $$ select 1 from public.access_keys
     where current_setting('tests.key_a') in (key_hash, key_prefix, name) $$,
  'the plaintext key is not stored'
);

-- Only the owner sees their keys.
select tests.authenticate_as('a_member');
select is_empty($$ select 1 from public.access_keys $$,
  'another member of the household cannot see the owner''s keys');
reset role;
select tests.authenticate_as('b_owner');
select is_empty($$ select 1 from public.access_keys $$,
  'another household cannot see the keys');
select throws_ok(
  $$ insert into public.access_keys (user_id, household_id, name, key_hash, key_prefix)
     values (tests.uid('b_owner'), tests.household_of('b_owner'), 'x', 'x', 'x') $$,
  '42501', null, 'keys cannot be inserted directly'
);
select set_config('tests.key_b', public.create_access_key('B phone'), true);
reset role;

-- Adding with a key (as anon, like Shortcuts) ---------------------------------------------

select tests.as_anon();
select is(public.add_from_token(current_setting('tests.key_a'), 'Eggs'),
  'Added Eggs to your list', 'a known item is added');
select is(public.add_from_token(current_setting('tests.key_a'), '  milk '),
  'Milk is already on your list', 'an item already on the list gets a message, not an error');
select is(public.add_from_token(current_setting('tests.key_a'), 'Bread'),
  'Added Bread to your list', 'a new name becomes a tracked item');
select is(public.add_from_token(current_setting('tests.key_a'), 'coffee'),
  'Added coffee to your list', 'a name only household B has is new for A');
select throws_ok(
  format('select public.add_from_token(%L, %L)', current_setting('tests.key_a'), '   '),
  '22023', null, 'blank input is refused');
select throws_ok(
  format('select public.add_from_token(%L, %L)', current_setting('tests.key_a'), repeat('a', 101)),
  '22023', null, 'input over 100 characters is refused');
reset role;

select results_eq(
  $$ select i.name, le.source, le.created_by from public.list_entries le
     join public.items i on i.id = le.item_id
     where le.household_id = tests.household_of('a_owner') and le.checked_off_at is null
       and i.name in ('Eggs', 'Bread', 'coffee') order by lower(i.name) $$,
  $$ values ('Bread'::text, 'shortcut'::text, tests.uid('a_owner')),
            ('coffee', 'shortcut', tests.uid('a_owner')),
            ('Eggs', 'shortcut', tests.uid('a_owner')) $$,
  'entries are in A, from the shortcut, by the key''s owner'
);
select is(
  (select count(*)::integer from public.list_entries le join public.items i on i.id = le.item_id
   where le.household_id = tests.household_of('a_owner') and i.name = 'Milk'),
  1, 'the duplicate added no second Milk entry'
);
select is(
  (select count(*)::integer from public.items where household_id = tests.household_of('a_owner')),
  4, 'A now tracks Milk, Eggs, Bread and coffee'
);
select is(
  (select count(*)::integer from public.list_entries where household_id = tests.household_of('b_owner')),
  1, 'household B''s list is untouched by A''s key'
);
select isnt(
  (select last_used_at from public.access_keys where name = 'iPhone'), null,
  'last_used_at is set when the key is used'
);
select is(
  (select last_used_at from public.access_keys where name = 'iPad'), null,
  'an unused key keeps last_used_at empty'
);

-- B's key only touches B.
select tests.as_anon();
select is(public.add_from_token(current_setting('tests.key_b'), 'Tea'),
  'Added Tea to your list', 'B''s key adds to B');
reset role;
select ok(
  exists (select 1 from public.items where household_id = tests.household_of('b_owner') and name = 'Tea')
  and not exists (select 1 from public.items where household_id = tests.household_of('a_owner') and name = 'Tea'),
  'Tea is in household B only'
);

-- Bad keys write nothing ------------------------------------------------------------------

select set_config('tests.entries_before', (select count(*) from public.list_entries)::text, true);
select set_config('tests.items_before', (select count(*) from public.items)::text, true);

select tests.as_anon();
select throws_ok($$ select public.add_from_token('tt_not-a-real-key', 'Butter') $$,
  '28000', null, 'a wrong key is refused');
select throws_ok($$ select public.add_from_token(null, 'Butter') $$,
  '28000', null, 'a missing key is refused');
reset role;

-- Revoking: only your own keys.
select tests.authenticate_as('a_member');
select throws_ok(
  format('select public.revoke_access_key(%L)', current_setting('tests.key_a_id')),
  'P0002', null, 'a member cannot revoke the owner''s key');
reset role;
select tests.authenticate_as('a_owner');
select lives_ok(
  format('select public.revoke_access_key(%L)', current_setting('tests.key_a_id')),
  'the owner revokes their key');
reset role;
select isnt((select revoked_at from public.access_keys where name = 'iPhone'), null,
  'revoked_at is set');

select tests.as_anon();
select throws_ok(
  format('select public.add_from_token(%L, %L)', current_setting('tests.key_a'), 'Butter'),
  '28000', null, 'a revoked key is refused');
reset role;

-- A key stops working when its owner leaves the household.
delete from public.household_members
where household_id = tests.household_of('b_owner') and user_id = tests.uid('b_owner');
select tests.as_anon();
select throws_ok(
  format('select public.add_from_token(%L, %L)', current_setting('tests.key_b'), 'Butter'),
  '28000', null, 'a key whose owner left the household is refused');
reset role;

select ok(
  (select count(*) from public.list_entries)::text = current_setting('tests.entries_before')
  and (select count(*) from public.items)::text = current_setting('tests.items_before'),
  'refused keys added no entries and no items'
);

-- Signed-out visitors still can't read the table.
select tests.as_anon();
select throws_ok($$ select id from public.access_keys $$, '42501', null,
  'anon cannot read access_keys');

select * from finish();
rollback;
