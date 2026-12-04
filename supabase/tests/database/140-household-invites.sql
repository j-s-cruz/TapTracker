-- Household invites (M4c task 2; ADR 0010). Any member makes a one-time code that expires after 7
-- days, and can revoke an unused one. Members read their household's invites, never the hash.
-- Joining only through accept_household_invite, which refuses unless the person's own household
-- is theirs alone and empty, and then deletes it. Households A and B, in both directions.
begin;
select plan(48);

select tests.seed_two_households();
select tests.create_user('c_new');    -- just signed up: an empty household of their own
select tests.create_user('d_new');    -- likewise
select tests.create_user('e_oneoff'); -- has a one-off on their list, and no items
select set_config('tests.a', tests.household_of('a_owner')::text, true);
select set_config('tests.b', tests.household_of('b_owner')::text, true);
select set_config('tests.c_old', tests.household_of('c_new')::text, true);
update public.households set name = 'Household A' where id = current_setting('tests.a')::uuid;
insert into public.list_entries (household_id, text) values (tests.household_of('e_oneoff'), 'Candles');

-- Structure -------------------------------------------------------------------------------

select has_table('public', 'household_invites', 'household_invites exists');
select columns_are('public', 'household_invites',
  array['id', 'household_id', 'code_hash', 'created_by', 'created_at', 'expires_at',
        'used_at', 'used_by', 'revoked_at'],
  'household_invites has the ADR 0010 columns');
select is_empty(
  $$ select privilege_type from information_schema.role_table_grants
     where table_schema = 'public' and table_name = 'household_invites'
       and grantee in ('anon', 'authenticated') and privilege_type <> 'SELECT' $$,
  'nobody writes household_invites directly'
);
select ok(
  not has_column_privilege('authenticated', 'public.household_invites', 'code_hash', 'select'),
  'signed-in users cannot read invite hashes'
);
select is_empty(
  $$ select f from unnest(array[
       'public.create_household_invite()',
       'public.revoke_household_invite(uuid)',
       'public.household_invite_preview(text)',
       'public.accept_household_invite(text)']) as f
     where not has_function_privilege('authenticated', f, 'execute')
        or has_function_privilege('anon', f, 'execute')
        or has_function_privilege('service_role', f, 'execute') $$,
  'only signed-in users can make, revoke, preview or accept invites'
);

-- Making invites --------------------------------------------------------------------------

select tests.authenticate_as('a_owner');
select set_config('tests.code_a', public.create_household_invite(), true);
select matches(current_setting('tests.code_a'), '^[A-Za-z0-9_-]{22}$',
  'create_household_invite returns 22 base64url characters');
select isnt(public.create_household_invite(), current_setting('tests.code_a'),
  'every code is different');
select results_eq(
  $$ select household_id, created_by, expires_at - created_at, used_at, used_by, revoked_at
     from public.household_invites order by created_at, id limit 1 $$,
  $$ values (current_setting('tests.a')::uuid, tests.uid('a_owner'), interval '7 days',
            null::timestamptz, null::uuid, null::timestamptz) $$,
  'the invite is for the maker''s household, by them, for 7 days, unused'
);
select throws_ok(
  $$ insert into public.household_invites (household_id, code_hash)
     values (current_setting('tests.a')::uuid, repeat('0', 64)) $$,
  '42501', null, 'invites cannot be inserted directly'
);
reset role;

select is(
  (select count(*)::integer from public.household_invites
   where code_hash = encode(sha256(convert_to(current_setting('tests.code_a'), 'UTF8')), 'hex')),
  1, 'only the SHA-256 hash of the code is stored'
);
select is_empty(
  $$ select 1 from public.household_invites where code_hash = current_setting('tests.code_a') $$,
  'the code itself is not stored'
);

-- Any member can make one, and sees the household's invites.
select tests.authenticate_as('a_member');
select set_config('tests.code_a_member', public.create_household_invite(), true);
select is((select count(*)::integer from public.household_invites), 3,
  'a member sees all of the household''s invites');
reset role;

-- B can't see or revoke A's invites; A can't see or revoke B's.
select tests.authenticate_as('b_owner');
select set_config('tests.code_b', public.create_household_invite(), true);
select is((select count(*)::integer from public.household_invites), 1,
  'household B sees only its own invite');
select set_config('tests.invite_b',
  (select id from public.household_invites limit 1)::text, true);
reset role;
select set_config('tests.invite_a',
  (select id from public.household_invites
   where code_hash = encode(sha256(convert_to(current_setting('tests.code_a'), 'UTF8')), 'hex'))::text,
  true);

select tests.authenticate_as('b_owner');
select throws_ok(
  format('select public.revoke_household_invite(%L)', current_setting('tests.invite_a')),
  'P0002', null, 'household B cannot revoke A''s invite');
reset role;
select tests.authenticate_as('a_owner');
select is((select count(*)::integer from public.household_invites
           where household_id = current_setting('tests.b')::uuid), 0,
  'household A cannot see B''s invite');
select throws_ok(
  format('select public.revoke_household_invite(%L)', current_setting('tests.invite_b')),
  'P0002', null, 'household A cannot revoke B''s invite');
reset role;
select is(
  (select count(*)::integer from public.household_invites where revoked_at is not null
   and household_id in (current_setting('tests.a')::uuid, current_setting('tests.b')::uuid)), 0,
  'neither invite was revoked'
);

-- Previewing ------------------------------------------------------------------------------

select tests.authenticate_as('c_new');
select results_eq(
  format('select household_name, invited_by, status from public.household_invite_preview(%L)',
         current_setting('tests.code_a')),
  $$ values ('Household A'::text, 'a_owner@example.com'::text, 'ok'::text) $$,
  'someone with an empty household sees the household, who invited them, and that they can join'
);
select is_empty(
  $$ select 1 from public.household_invite_preview('not-a-real-code-at-all') $$,
  'an unknown code shows nothing'
);
reset role;
select tests.authenticate_as('a_owner');
select is(
  (select status from public.household_invite_preview(current_setting('tests.code_a'))),
  'member', 'a member of the household is told they are in it already');
reset role;
select tests.authenticate_as('b_owner');
select is(
  (select status from public.household_invite_preview(current_setting('tests.code_a'))),
  'not_empty', 'B, whose list has items, is told they cannot join yet');
reset role;
select tests.authenticate_as('a_member');
select is(
  (select status from public.household_invite_preview(current_setting('tests.code_b'))),
  'shared', 'A''s member, who shares a household, is told they cannot join B');
reset role;

-- Joining is refused, and changes nothing ------------------------------------------------------

select tests.authenticate_as('b_owner');
select throws_ok(
  format('select public.accept_household_invite(%L)', current_setting('tests.code_a')),
  '55000', null, 'B, whose household has items, cannot join A');
reset role;
select tests.authenticate_as('a_owner');
select throws_ok(
  format('select public.accept_household_invite(%L)', current_setting('tests.code_b')),
  '55000', null, 'A''s owner, whose household has members, cannot join B');
reset role;
select tests.authenticate_as('e_oneoff');
select throws_ok(
  format('select public.accept_household_invite(%L)', current_setting('tests.code_a')),
  '55000', null, 'someone with only a one-off on their list cannot join');
select throws_ok(
  $$ select public.accept_household_invite('not-a-real-code-at-all') $$,
  'P0002', null, 'an unknown code is refused');
reset role;

select ok(
  (select count(*) from public.household_members where household_id = current_setting('tests.a')::uuid) = 2
  and (select count(*) from public.household_members where household_id = current_setting('tests.b')::uuid) = 1
  and (select count(*) from public.items where household_id = current_setting('tests.b')::uuid) = 1
  and exists (select 1 from public.households where id = tests.household_of('e_oneoff')),
  'refused joins changed no membership or household'
);
select is(
  (select count(*)::integer from public.household_invites where used_at is not null
   and household_id in (current_setting('tests.a')::uuid, current_setting('tests.b')::uuid)), 0,
  'refused joins used no invite'
);

-- Joining ---------------------------------------------------------------------------------

-- c_new set up Siri and reminders before joining: they come along.
insert into public.access_keys (user_id, household_id, name, key_hash, key_prefix)
values (tests.uid('c_new'), current_setting('tests.c_old')::uuid, 'c phone', repeat('c', 64), 'cccccccc');
insert into public.push_subscriptions (household_id, user_id, session_id, endpoint, p256dh, auth)
values (current_setting('tests.c_old')::uuid, tests.uid('c_new'), gen_random_uuid(),
        'https://web.push.apple.com/Qc' || repeat('x', 40), repeat('B', 87), repeat('a', 22));

select tests.authenticate_as('c_new');
select is(public.accept_household_invite(current_setting('tests.code_a')),
  current_setting('tests.a')::uuid, 'someone with an empty household joins A');
select results_eq(
  $$ select household_id, role from public.household_members where user_id = tests.uid('c_new') $$,
  $$ values (current_setting('tests.a')::uuid, 'member'::text) $$,
  'they are a member of A, and of nothing else'
);
select set_eq(
  $$ select coalesce(text, (select name from public.items i where i.id = item_id))
     from public.list_entries $$,
  array['Milk', 'Candles'], 'they now see A''s list');
select is(
  public.accept_household_invite(current_setting('tests.code_a')),
  current_setting('tests.a')::uuid, 'opening their own used invite again is harmless');
reset role;

select is_empty(
  $$ select 1 from public.households where id = current_setting('tests.c_old')::uuid $$,
  'their empty sign-up household is gone'
);
select results_eq(
  $$ select used_by, used_at is not null from public.household_invites
     where id = current_setting('tests.invite_a')::uuid $$,
  $$ values (tests.uid('c_new'), true) $$,
  'the invite is marked used, by them'
);
select ok(
  (select household_id from public.access_keys where user_id = tests.uid('c_new'))
    = current_setting('tests.a')::uuid
  and (select household_id from public.push_subscriptions where user_id = tests.uid('c_new'))
    = current_setting('tests.a')::uuid,
  'their access key and reminder device moved with them'
);
select ok(
  (select count(*) from public.household_members where household_id = current_setting('tests.b')::uuid) = 1
  and not exists (select 1 from public.household_members
                  where household_id = current_setting('tests.b')::uuid and user_id = tests.uid('c_new')),
  'household B is untouched'
);

-- A used, expired or revoked invite is refused.
select tests.authenticate_as('d_new');
select throws_ok(
  format('select public.accept_household_invite(%L)', current_setting('tests.code_a')),
  '22023', null, 'a used invite is refused');
select is(
  (select status from public.household_invite_preview(current_setting('tests.code_a'))),
  'used', 'and its preview says so');
reset role;

update public.household_invites set expires_at = now() - interval '1 second'
where code_hash = encode(sha256(convert_to(current_setting('tests.code_a_member'), 'UTF8')), 'hex');
select tests.authenticate_as('d_new');
select throws_ok(
  format('select public.accept_household_invite(%L)', current_setting('tests.code_a_member')),
  '22023', null, 'an expired invite is refused');
select is(
  (select status from public.household_invite_preview(current_setting('tests.code_a_member'))),
  'expired', 'and its preview says so');
reset role;

select tests.authenticate_as('b_owner');
select lives_ok(
  format('select public.revoke_household_invite(%L)', current_setting('tests.invite_b')),
  'a member revokes their household''s unused invite');
reset role;
select tests.authenticate_as('d_new');
select throws_ok(
  format('select public.accept_household_invite(%L)', current_setting('tests.code_b')),
  '22023', null, 'a revoked invite is refused');
select is(
  (select status from public.household_invite_preview(current_setting('tests.code_b'))),
  'revoked', 'and its preview says so');
reset role;

select ok(
  exists (select 1 from public.households where id = tests.household_of('d_new'))
  and not exists (select 1 from public.household_members
                  where user_id = tests.uid('d_new')
                    and household_id in (current_setting('tests.a')::uuid, current_setting('tests.b')::uuid)),
  'refused invites leave the person in their own household'
);

-- A used invite can't be revoked; revoking twice is fine.
select tests.authenticate_as('a_owner');
select lives_ok(
  format('select public.revoke_household_invite(%L)', current_setting('tests.invite_a')),
  'revoking a used invite does nothing, without an error');
reset role;
select is(
  (select revoked_at from public.household_invites where id = current_setting('tests.invite_a')::uuid),
  null, 'a used invite stays used, not revoked');

-- Signed-out visitors can do nothing.
select tests.as_anon();
select throws_ok(
  format('select public.accept_household_invite(%L)', current_setting('tests.code_b')),
  '42501', null, 'anon cannot accept an invite');
select throws_ok($$ select public.create_household_invite() $$,
  '42501', null, 'anon cannot make an invite');
reset role;

select * from finish();
rollback;
