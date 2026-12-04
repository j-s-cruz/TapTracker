-- Structural guarantees for every table (ADR 0003): RLS is on everywhere, signed-out visitors
-- can't touch anything, and the tables that only functions may write have no write grants.
begin;
select plan(13);

select has_table('public', 'households', 'households exists');
select has_table('public', 'household_members', 'household_members exists');
select has_table('public', 'items', 'items exists');
select has_table('public', 'list_entries', 'list_entries exists');
select has_table('public', 'restock_events', 'restock_events exists');

-- Row-level security is on for every table in public, now and for any table added later.
select is_empty(
  $$ select c.relname from pg_class c
     where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'p')
       and not c.relrowsecurity $$,
  'every table in public has row-level security on'
);

-- Signed-out visitors have no privilege on any table.
select is_empty(
  $$ select table_name || ': ' || privilege_type from information_schema.role_table_grants
     where table_schema = 'public' and grantee = 'anon' $$,
  'anon has no privilege on any table in public'
);

-- Privileges row-level security doesn't cover are never granted to signed-in users.
select is_empty(
  $$ select table_name || ': ' || privilege_type from information_schema.role_table_grants
     where table_schema = 'public' and grantee = 'authenticated'
       and privilege_type in ('TRUNCATE', 'TRIGGER', 'REFERENCES') $$,
  'authenticated has no truncate, trigger or references privilege'
);

-- Households, memberships and purchase history are written only by the sign-up trigger and
-- database functions (ADR 0003).
select is_empty(
  $$ select table_name || ': ' || privilege_type from information_schema.role_table_grants
     where table_schema = 'public' and grantee = 'authenticated'
       and table_name in ('households', 'household_members', 'restock_events')
       and privilege_type <> 'SELECT' $$,
  'households, household_members and restock_events are read-only for signed-in users'
);

-- A row's household can never be changed, so nothing can be moved into another household.
select ok(
  not has_column_privilege('authenticated', 'public.items', 'household_id', 'update')
  and not has_column_privilege('authenticated', 'public.list_entries', 'household_id', 'update')
  and not has_column_privilege('authenticated', 'public.list_entries', 'item_id', 'update'),
  'signed-in users cannot change which household or item a row belongs to'
);

-- Check-offs only through check_off_list_entry, so the purchase is always recorded with it.
select ok(
  not has_column_privilege('authenticated', 'public.list_entries', 'checked_off_at', 'update')
  and not has_column_privilege('authenticated', 'public.list_entries', 'checked_off_at', 'insert'),
  'signed-in users cannot set checked_off_at directly'
);

select has_schema('private', 'the private schema for helpers exists');
-- The exceptions: Shortcuts call these with an access key, and the reminder job and the "added"
-- sender with the job key, all with no session (ADR 0005, ADR 0006, ADR 0009, ADR 0011).
select set_eq(
  $$ select p.oid::regprocedure::text from pg_proc p
     where p.pronamespace in ('public'::regnamespace, 'private'::regnamespace)
       and has_function_privilege('anon', p.oid, 'execute') $$,
  array['add_from_token(text,text)', 'add_tag_from_token(text,text)',
        'reminder_households(text)', 'claim_reminder(text,uuid,date)',
        'finish_reminder(text,uuid,text,integer,integer,uuid[])',
        'claim_added_notifications(text)'],
  'anon can execute the access key and job key functions, no other function in public or private'
);

select * from finish();
rollback;
