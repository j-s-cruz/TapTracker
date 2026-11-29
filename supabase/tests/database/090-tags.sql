-- Stickers (M2b; ADR 0001, ADR 0006). Members link stickers to their own household's items;
-- every tap is recorded in tag_taps. Shortcuts taps arrive as `anon` with an access key through
-- add_tag_from_token, /t/<tagId> visits as a signed-in member through add_tag. Neither can
-- reach another household's sticker.
begin;
select plan(54);

select tests.seed_two_households();

-- IDs as postgres, for aiming at rows the asserting user can't see.
select set_config('tests.a', tests.household_of('a_owner')::text, true);
select set_config('tests.b', tests.household_of('b_owner')::text, true);
select set_config('tests.a_milk',
  (select id from public.items where household_id = tests.household_of('a_owner') and name = 'Milk')::text, true);
select set_config('tests.a_eggs',
  (select id from public.items where household_id = tests.household_of('a_owner') and name = 'Eggs')::text, true);
select set_config('tests.b_coffee',
  (select id from public.items where household_id = tests.household_of('b_owner') and name = 'Coffee')::text, true);

-- Structure -------------------------------------------------------------------------------

select has_table('public', 'tags', 'tags exists');
select has_table('public', 'tag_taps', 'tag_taps exists');
select columns_are('public', 'tags',
  array['tag_id', 'household_id', 'item_id', 'created_by', 'created_at'],
  'tags maps a tag_id to an item in a household');
select columns_are('public', 'tag_taps',
  array['id', 'household_id', 'tag_id', 'item_id', 'tapped_by', 'via', 'added', 'tapped_at'],
  'tag_taps records each tap');
select ok(
  not has_column_privilege('authenticated', 'public.tags', 'household_id', 'update')
  and not has_column_privilege('authenticated', 'public.tags', 'tag_id', 'update'),
  'a sticker cannot be moved to another household or renumbered'
);
select is_empty(
  $$ select privilege_type from information_schema.role_table_grants
     where table_schema = 'public' and table_name = 'tag_taps'
       and grantee in ('anon', 'authenticated') and privilege_type <> 'SELECT' $$,
  'nobody writes tag_taps directly'
);
select ok(
  has_function_privilege('anon', 'public.add_tag_from_token(text, text)', 'execute')
  and not has_function_privilege('authenticated', 'public.add_tag_from_token(text, text)', 'execute'),
  'add_tag_from_token is for anon (Shortcuts) only'
);
select ok(
  has_function_privilege('authenticated', 'public.add_tag(text)', 'execute')
  and not has_function_privilege('anon', 'public.add_tag(text)', 'execute'),
  'add_tag is for signed-in users only'
);

-- Members manage their own household's stickers ------------------------------------------

select tests.authenticate_as('a_owner');
select lives_ok(
  format($$ insert into public.tags (household_id, tag_id, item_id) values (%L, 'AAAAAAAAAAAAmilk', %L) $$,
    current_setting('tests.a'), current_setting('tests.a_milk')),
  'an owner links a sticker to their item');
select is((select created_by from public.tags where tag_id = 'AAAAAAAAAAAAmilk'), tests.uid('a_owner'),
  'created_by is the signed-in user');
select throws_ok(
  format($$ insert into public.tags (household_id, tag_id, item_id) values (%L, 'too-short', %L) $$,
    current_setting('tests.a'), current_setting('tests.a_milk')),
  '23514', null, 'a tag_id must be 12+ base62 characters');
reset role;

select tests.authenticate_as('a_member');
select lives_ok(
  format($$ insert into public.tags (household_id, tag_id, item_id) values (%L, 'AAAAAAAAAAAAeggs', %L) $$,
    current_setting('tests.a'), current_setting('tests.a_eggs')),
  'a member links a sticker too');
select is((select count(*)::integer from public.tags), 2, 'the member sees both of A''s stickers');
reset role;

select tests.authenticate_as('b_owner');
select lives_ok(
  format($$ insert into public.tags (household_id, tag_id, item_id) values (%L, 'BBBBBBBBBBcoffee', %L) $$,
    current_setting('tests.b'), current_setting('tests.b_coffee')),
  'household B links its own sticker');
select results_eq($$ select tag_id from public.tags $$, $$ values ('BBBBBBBBBBcoffee'::text) $$,
  'B sees only its own sticker');
select throws_ok(
  format($$ insert into public.tags (household_id, tag_id, item_id) values (%L, 'BBBBBBBBBBBBintoA', %L) $$,
    current_setting('tests.a'), current_setting('tests.a_milk')),
  '42501', null, 'B cannot add a sticker to household A');
select throws_ok(
  format($$ insert into public.tags (household_id, tag_id, item_id) values (%L, 'BBBBBBBBBBBBaItem', %L) $$,
    current_setting('tests.b'), current_setting('tests.a_milk')),
  '23503', null, 'B cannot point its own sticker at A''s item');
select throws_ok(
  format($$ update public.tags set item_id = %L where tag_id = 'BBBBBBBBBBcoffee' $$,
    current_setting('tests.a_milk')),
  '23503', null, 'B cannot reassign its sticker to A''s item');
select is_empty(
  $$ update public.tags set item_id = item_id where tag_id = 'AAAAAAAAAAAAmilk' returning 1 $$,
  'B cannot update A''s sticker');
select is_empty(
  $$ delete from public.tags where tag_id = 'AAAAAAAAAAAAmilk' returning 1 $$,
  'B cannot delete A''s sticker');
select throws_ok(
  $$ update public.tags set household_id = household_id where tag_id = 'BBBBBBBBBBcoffee' $$,
  '42501', null, 'nobody can change a sticker''s household');
reset role;

select is((select item_id from public.tags where tag_id = 'AAAAAAAAAAAAmilk')::text,
  current_setting('tests.a_milk'), 'A''s sticker is unchanged by B');

-- Taps through Shortcuts (anon + access key) ----------------------------------------------

select tests.authenticate_as('a_owner');
select set_config('tests.key_a', public.create_access_key('iPhone'), true);
reset role;
select tests.authenticate_as('b_owner');
select set_config('tests.key_b', public.create_access_key('B phone'), true);
reset role;

select tests.as_anon();
select is(public.add_tag_from_token(current_setting('tests.key_a'), 'AAAAAAAAAAAAeggs'),
  'Added Eggs to your list', 'tapping A''s Eggs sticker adds Eggs');
select is(public.add_tag_from_token(current_setting('tests.key_a'), 'AAAAAAAAAAAAeggs'),
  'Eggs is already on your list', 'a second tap gets a message, not a duplicate');
select is(public.add_tag_from_token(current_setting('tests.key_a'), 'AAAAAAAAAAAAmilk'),
  'Milk is already on your list', 'Milk was already on the list');
reset role;

select results_eq(
  $$ select le.source, le.created_by from public.list_entries le
     where le.item_id = current_setting('tests.a_eggs')::uuid and le.checked_off_at is null $$,
  $$ values ('tag'::text, tests.uid('a_owner')) $$,
  'the entry comes from a tag, added by the key''s owner'
);
select results_eq(
  $$ select tag_id, item_id, tapped_by, via, added from public.tag_taps
     where household_id = current_setting('tests.a')::uuid order by tapped_at, added desc, tag_id $$,
  $$ values ('AAAAAAAAAAAAeggs'::text, current_setting('tests.a_eggs')::uuid, tests.uid('a_owner'), 'shortcut'::text, true),
            ('AAAAAAAAAAAAeggs', current_setting('tests.a_eggs')::uuid, tests.uid('a_owner'), 'shortcut', false),
            ('AAAAAAAAAAAAmilk', current_setting('tests.a_milk')::uuid, tests.uid('a_owner'), 'shortcut', false) $$,
  'every tap is recorded, duplicates included, with whether it added an entry'
);

-- Another household's sticker, or a bad key, writes nothing.
select set_config('tests.entries_before', (select count(*) from public.list_entries)::text, true);
select set_config('tests.taps_before', (select count(*) from public.tag_taps)::text, true);

select tests.as_anon();
select throws_ok(
  format('select public.add_tag_from_token(%L, %L)', current_setting('tests.key_a'), 'BBBBBBBBBBcoffee'),
  'P0002', null, 'A''s key cannot use B''s sticker');
select throws_ok(
  format('select public.add_tag_from_token(%L, %L)', current_setting('tests.key_a'), 'ZZZZZZZZZZZZnone'),
  'P0002', null, 'an unknown sticker is not found');
select throws_ok(
  format('select public.add_tag_from_token(%L, %L)', current_setting('tests.key_a'), 'not a tag!'),
  '22023', null, 'a malformed tag id is refused');
select throws_ok(
  format('select public.add_tag_from_token(%L, %L)', 'tt_not-a-real-key', 'AAAAAAAAAAAAeggs'),
  '28000', null, 'a wrong key is refused');
select throws_ok(
  format('select public.add_tag_from_token(%L, %L)', 'tt_not-a-real-key', 'not a tag!'),
  '28000', null, 'the key is checked before the tag');
select throws_ok(
  format('select public.add_tag(%L)', 'AAAAAAAAAAAAeggs'),
  '42501', null, 'anon cannot call add_tag');
reset role;

select ok(
  (select count(*) from public.list_entries)::text = current_setting('tests.entries_before')
  and (select count(*) from public.tag_taps)::text = current_setting('tests.taps_before'),
  'refused taps added no entries and recorded no taps'
);
select is(
  (select count(*)::integer from public.list_entries where household_id = current_setting('tests.b')::uuid),
  1, 'household B''s list is untouched'
);

-- B's key with B's sticker works, in B only.
select tests.as_anon();
select is(public.add_tag_from_token(current_setting('tests.key_b'), 'BBBBBBBBBBcoffee'),
  'Coffee is already on your list', 'B''s key taps B''s sticker');
reset role;

-- A revoked key stops working.
select tests.authenticate_as('a_owner');
select lives_ok(
  format('select public.revoke_access_key(%L)',
    (select id from public.access_keys where name = 'iPhone')),
  'the owner revokes their key');
reset role;
select tests.as_anon();
select throws_ok(
  format('select public.add_tag_from_token(%L, %L)', current_setting('tests.key_a'), 'AAAAAAAAAAAAeggs'),
  '28000', null, 'a revoked key cannot tap');
reset role;

-- Taps from the /t/<tagId> page (signed-in member) ----------------------------------------

-- Check off Eggs so the page's tap adds it again.
select tests.authenticate_as('a_owner');
select lives_ok(
  format('select public.check_off_list_entry(%L)',
    (select id from public.list_entries where item_id = current_setting('tests.a_eggs')::uuid and checked_off_at is null)),
  'Eggs is checked off');
reset role;

select tests.authenticate_as('a_member');
select is(public.add_tag('AAAAAAAAAAAAeggs'), 'Added Eggs to your list',
  'a member visiting the sticker URL adds its item');
select is(public.add_tag('AAAAAAAAAAAAeggs'), 'Eggs is already on your list',
  'visiting again gets the duplicate message');
select throws_ok($$ select public.add_tag('BBBBBBBBBBcoffee') $$, 'P0002', null,
  'a member of A cannot use B''s sticker');
select throws_ok($$ select public.add_tag('nope') $$, '22023', null,
  'a malformed tag id is refused');
select results_eq(
  $$ select tapped_by, via, added from public.tag_taps where via = 'link' order by added desc $$,
  $$ values (tests.uid('a_member'), 'link'::text, true), (tests.uid('a_member'), 'link', false) $$,
  'page taps are recorded as link taps by the visitor'
);
reset role;

select tests.authenticate_as('b_owner');
select throws_ok($$ select public.add_tag('AAAAAAAAAAAAeggs') $$, 'P0002', null,
  'B cannot use A''s sticker from the page');
select is_empty($$ select 1 from public.tag_taps where household_id <> tests.household_of('b_owner') $$,
  'B cannot see A''s taps');
select is((select count(*)::integer from public.tag_taps), 1, 'B sees its own one tap');
select throws_ok(
  format($$ insert into public.tag_taps (household_id, item_id, via, added) values (%L, %L, 'link', true) $$,
    current_setting('tests.b'), current_setting('tests.b_coffee')),
  '42501', null, 'taps cannot be inserted directly');
reset role;

-- Reassigning and deleting -----------------------------------------------------------------

select tests.authenticate_as('a_owner');
select results_eq(
  format($$ update public.tags set item_id = %L where tag_id = 'AAAAAAAAAAAAeggs' returning item_id $$,
    current_setting('tests.a_milk')),
  format($$ values (%L::uuid) $$, current_setting('tests.a_milk')),
  'reassigning a sticker is an update of its item');
select is(public.add_tag('AAAAAAAAAAAAeggs'), 'Milk is already on your list',
  'the reassigned sticker now means Milk');
select results_eq(
  $$ delete from public.tags where tag_id = 'AAAAAAAAAAAAeggs' returning tag_id $$,
  $$ values ('AAAAAAAAAAAAeggs'::text) $$,
  'a member deletes their sticker');
select is(
  (select count(*)::integer from public.tag_taps where tag_id is null and household_id = current_setting('tests.a')::uuid),
  5, 'its taps stay as history, without the sticker');
reset role;

-- Signed-out visitors can't read either table.
select tests.as_anon();
select throws_ok($$ select tag_id from public.tags $$, '42501', null, 'anon cannot read tags');
select throws_ok($$ select id from public.tag_taps $$, '42501', null, 'anon cannot read tag_taps');
reset role;

select * from finish();
rollback;
