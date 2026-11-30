-- Purchase history for predictions (M3 task 4; ADR 0007): item_purchase_history gives one row
-- per item with its newest 20 check-offs and the latest purchase's quantity, through RLS
-- (security_invoker). Nobody can write through it.
begin;
select plan(23);

select tests.seed_two_households();

select set_config('tests.a', tests.household_of('a_owner')::text, true);
select set_config('tests.b', tests.household_of('b_owner')::text, true);
select set_config(
  'tests.b_item',
  (select id::text from public.items where household_id = tests.household_of('b_owner')),
  true
);
select set_config(
  'tests.b_entry',
  (select id::text from public.list_entries where household_id = tests.household_of('b_owner')),
  true
);

-- History as postgres. Milk was bought 21 times (1 to 21 days ago), Bread 20 times, Rice 1,100
-- times and Salt once. Butter was never bought. B bought Coffee twice.
insert into public.items (household_id, name, category, package_size) values
  (current_setting('tests.a')::uuid, 'Bread', null, null),
  (current_setting('tests.a')::uuid, 'Butter', 'Dairy', '454 g'),
  (current_setting('tests.a')::uuid, 'Rice', null, null),
  (current_setting('tests.a')::uuid, 'Salt', null, null),
  (current_setting('tests.a')::uuid, 'Tea', null, null),
  (current_setting('tests.a')::uuid, 'Jam', null, null);

insert into public.restock_events (household_id, item_id, bought_at)
select i.household_id, i.id, now() - make_interval(days => d)
from public.items i
join (values ('Milk', 21), ('Bread', 20), ('Rice', 1100), ('Salt', 1)) as h(name, times)
  on h.name = i.name
cross join lateral generate_series(1, h.times) as d
where i.household_id = current_setting('tests.a')::uuid;

insert into public.restock_events (household_id, item_id, bought_at)
select current_setting('tests.b')::uuid, current_setting('tests.b_item')::uuid,
       now() - make_interval(days => d)
from unnest(array[1, 5]) as d;

-- Eggs: an older purchase of 5, then a newer one whose list entry is gone.
with entry as (
  insert into public.list_entries (household_id, item_id, quantity, checked_off_at)
  select i.household_id, i.id, 5, now() - interval '9 days' from public.items i
  where i.household_id = current_setting('tests.a')::uuid and i.name = 'Eggs'
  returning id, household_id, item_id
)
insert into public.restock_events (household_id, item_id, list_entry_id, bought_at)
select household_id, item_id, id, now() - interval '9 days' from entry
union all
select household_id, item_id, null, now() - interval '2 days' from entry;

-- Jam: a purchase wrongly pointing at household B's list entry, which the database allows.
update public.list_entries set quantity = 7 where id = current_setting('tests.b_entry')::uuid;
insert into public.restock_events (household_id, item_id, list_entry_id)
select i.household_id, i.id, current_setting('tests.b_entry')::uuid from public.items i
where i.household_id = current_setting('tests.a')::uuid and i.name = 'Jam';

select ok(
  (select 'security_invoker=true' = any(c.reloptions) from pg_class c
   where c.oid = to_regclass('public.item_purchase_history')),
  'item_purchase_history runs with the reader''s rights, so RLS applies'
);

-- As postgres, which skips RLS: the view itself never mixes households.
select is(
  (select last_quantity from public.item_purchase_history
   where household_id = current_setting('tests.a')::uuid and name = 'Jam'),
  null,
  'a quantity never comes from another household''s list entry'
);

select tests.authenticate_as('a_member');

select results_eq(
  $$ select name from public.item_purchase_history order by name collate "C" $$,
  array['Bread', 'Butter', 'Eggs', 'Jam', 'Milk', 'Rice', 'Salt', 'Tea'],
  'a member sees one row for each of their household''s items, even with over 1,000 purchases'
);
select results_eq(
  $$ select category, package_size, recent_purchases, last_quantity
     from public.item_purchase_history where name = 'Butter' $$,
  $$ values ('Dairy'::text, '454 g'::text, '{}'::timestamptz[], null::integer) $$,
  'an item never bought has its details and an empty list'
);
select is(
  (select recent_purchases from public.item_purchase_history where name = 'Salt'),
  array[now() - interval '1 day'],
  'one purchase is listed'
);
select is(
  (select cardinality(recent_purchases) from public.item_purchase_history where name = 'Bread'),
  20,
  'all 20 of 20 purchases are listed'
);
select is(
  (select recent_purchases from public.item_purchase_history where name = 'Milk'),
  (select array_agg(now() - make_interval(days => d) order by d) from generate_series(1, 20) as d),
  'only the newest 20 of 21 purchases are listed, newest first'
);
select is(
  (select cardinality(recent_purchases) from public.item_purchase_history where name = 'Rice'),
  20,
  'over 1,000 purchases still give 20'
);

-- The latest purchase's quantity, or null when it isn't known.
select is(
  (select last_quantity from public.item_purchase_history where name = 'Eggs'),
  null,
  'a missing latest quantity is null, not an older purchase''s quantity'
);
select is(
  (select cardinality(recent_purchases) from public.item_purchase_history where name = 'Eggs'),
  2,
  'a purchase whose list entry is gone still counts'
);
insert into public.list_entries (household_id, item_id, quantity)
select household_id, id, 3 from public.items where name = 'Tea';
select is(
  (select cardinality(recent_purchases) from public.item_purchase_history where name = 'Tea'),
  0,
  'being on the list is not a purchase'
);
select public.check_off_list_entry(le.id) from public.list_entries le
  join public.items i on i.id = le.item_id where i.name = 'Tea';
select results_eq(
  $$ select recent_purchases, last_quantity from public.item_purchase_history where name = 'Tea' $$,
  $$ values (array[now()], 3) $$,
  'a check-off appears with its quantity'
);
select public.uncheck_list_entry(le.id) from public.list_entries le
  join public.items i on i.id = le.item_id where i.name = 'Tea';
select results_eq(
  $$ select recent_purchases, last_quantity from public.item_purchase_history where name = 'Tea' $$,
  $$ values ('{}'::timestamptz[], null::integer) $$,
  'undoing the only check-off removes the purchase and its quantity'
);

-- Household separation, both ways.
select is_empty(
  $$ select 1 from public.item_purchase_history
     where household_id = current_setting('tests.b')::uuid
        or item_id = current_setting('tests.b_item')::uuid $$,
  'A cannot see household B''s items or purchases, even knowing their ids'
);
reset role;
select tests.authenticate_as('b_owner');
select results_eq(
  $$ select name, cardinality(recent_purchases) from public.item_purchase_history $$,
  $$ values ('Coffee'::text, 2) $$,
  'B sees only their own item and purchases'
);

-- Read-only.
select ok(
  has_table_privilege('authenticated', 'public.item_purchase_history', 'select'),
  'signed-in users can read item_purchase_history'
);
select is_empty(
  $$ select p from unnest(array['insert', 'update', 'delete']) as p
     where has_table_privilege('authenticated', 'public.item_purchase_history', p)
        or (p <> 'delete'
            and has_any_column_privilege('authenticated', 'public.item_purchase_history', p)) $$,
  'signed-in users have no write privilege on it'
);
select throws_ok(
  $$ insert into public.item_purchase_history (household_id, name)
     values (current_setting('tests.b')::uuid, 'Forged') $$
);
select throws_ok(
  $$ update public.item_purchase_history set name = 'Forged' $$
);
select throws_ok(
  $$ delete from public.item_purchase_history $$
);
reset role;
select is(
  (select name from public.items where id = current_setting('tests.b_item')::uuid),
  'Coffee',
  'the item is unchanged after the refused writes'
);
select ok(
  not has_table_privilege('service_role', 'public.item_purchase_history', 'select'),
  'service_role cannot read item_purchase_history'
);

select tests.as_anon();
select throws_ok(
  $$ select item_id from public.item_purchase_history $$,
  '42501', null, 'anon cannot read item_purchase_history'
);

select * from finish();
rollback;
