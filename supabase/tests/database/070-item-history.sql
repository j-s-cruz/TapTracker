-- Item history for the Add screen (M1 task 4b): item_history gives each item's last add, last
-- purchase and purchases in 90 days, through RLS (security_invoker), and members can hide an
-- item from Recent/Frequent with items.hidden_at.
begin;
select plan(11);

select tests.seed_two_households();

-- History as postgres: Milk bought 3 times in 90 days (one older purchase doesn't count),
-- Eggs once; B's Coffee twice.
-- (Scoped by household: as postgres, the local dev seed's items are visible too.)
insert into public.restock_events (household_id, item_id, bought_at)
select i.household_id, i.id, now() - make_interval(days => d)
from public.items i, unnest(array[2, 9, 16, 120]) as d
where i.name = 'Milk' and i.household_id = tests.household_of('a_owner');
insert into public.restock_events (household_id, item_id, bought_at)
select i.household_id, i.id, now() - interval '4 days' from public.items i
where i.name = 'Eggs' and i.household_id = tests.household_of('a_owner');
insert into public.restock_events (household_id, item_id, bought_at)
select i.household_id, i.id, now() - make_interval(days => d)
from public.items i, unnest(array[1, 5]) as d
where i.name = 'Coffee' and i.household_id = tests.household_of('b_owner');

select ok(
  (select 'security_invoker=true' = any(c.reloptions) from pg_class c
   where c.oid = 'public.item_history'::regclass),
  'item_history runs with the reader''s rights, so RLS applies'
);

select tests.authenticate_as('a_member');

select set_eq(
  $$ select name from public.item_history $$,
  array['Milk', 'Eggs'],
  'a member sees history for exactly their household''s items'
);
select is(
  (select times_bought_90d from public.item_history where name = 'Milk'),
  3,
  'purchases older than 90 days are not counted'
);
select is(
  (select times_bought_90d from public.item_history where name = 'Eggs'),
  1,
  'Eggs was bought once'
);
select ok(
  (select last_bought_at > now() - interval '3 days' from public.item_history where name = 'Milk'),
  'last_bought_at is the most recent purchase'
);
select isnt(
  (select last_added_at from public.item_history where name = 'Milk'),
  null,
  'last_added_at comes from the list entry'
);

-- Hiding: members set and clear hidden_at on their own items.
select lives_ok(
  $$ update public.items set hidden_at = now() where name = 'Eggs' $$,
  'a member can hide an item'
);
select isnt(
  (select hidden_at from public.item_history where name = 'Eggs'),
  null,
  'item_history shows the item as hidden'
);
select lives_ok(
  $$ update public.items set hidden_at = null where name = 'Eggs' $$,
  'a member can unhide an item'
);

-- B's items can't be hidden from A (RLS: the update matches nothing).
update public.items set hidden_at = now() where name = 'Coffee';
reset role;
select is(
  (select hidden_at from public.items
   where name = 'Coffee' and household_id = tests.household_of('b_owner')),
  null,
  'A cannot hide household B''s item'
);

select tests.as_anon();
select throws_ok($$ select item_id from public.item_history $$, '42501', null, 'anon cannot read item_history');

select * from finish();
rollback;
