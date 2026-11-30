-- Local development data only: loaded by `supabase db reset`, never pushed to the hosted
-- project, and not used by tests. One fictional user whose household has a few items.
--
-- Sign in locally as dev@example.com / local-dev-only (a local-only credential; the local
-- stack is never reachable from outside this machine).

do $$
declare
  dev_id uuid := '00000000-0000-4000-8000-000000000001';
  home uuid;
begin
  -- A confirmed email user, as Supabase Auth would create it. The sign-up trigger creates
  -- their household.
  insert into auth.users (
    instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
    raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
    confirmation_token, recovery_token, email_change_token_new, email_change
  ) values (
    '00000000-0000-0000-0000-000000000000', dev_id, 'authenticated', 'authenticated',
    'dev@example.com', extensions.crypt('local-dev-only', extensions.gen_salt('bf')), now(),
    '{"provider":"email","providers":["email"]}', '{}', now(), now(),
    '', '', '', ''
  );

  insert into auth.identities (id, user_id, provider_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
  values (gen_random_uuid(), dev_id, dev_id::text,
          jsonb_build_object('sub', dev_id::text, 'email', 'dev@example.com', 'email_verified', true),
          'email', now(), now(), now());

  select household_id into home from public.household_members where user_id = dev_id;
  update public.households set name = 'Dev household' where id = home;

  insert into public.items (household_id, name, category, package_size) values
    (home, 'Milk (2%)', 'Dairy', '1 gal'),
    (home, 'Eggs', 'Dairy', '12 eggs'),
    (home, 'Coffee', 'Pantry', '340 g'),
    (home, 'Bananas', 'Produce', null),
    (home, 'Bread', 'Bakery', '1 loaf');

  -- A few weeks of purchases, so the Add screen's Recent and Frequent lists (M1 task 4b) and
  -- predictions (M3) have history to show. Milk 5×, Eggs 3×, Coffee 2×, Bread 1×.
  insert into public.restock_events (household_id, item_id, bought_at)
  select home, i.id, now() - make_interval(days => d)
  from public.items i
  join (values
    ('Milk (2%)', 35), ('Milk (2%)', 28), ('Milk (2%)', 21), ('Milk (2%)', 15), ('Milk (2%)', 8),
    ('Eggs', 20), ('Eggs', 12), ('Eggs', 3),
    ('Coffee', 25), ('Coffee', 6),
    ('Bread', 2)
  ) as h(name, d) on h.name = i.name
  where i.household_id = home;

  insert into public.list_entries (household_id, item_id, text, source, created_by)
  select home, i.id, null, 'manual', dev_id from public.items i
  where i.household_id = home and i.name in ('Milk (2%)', 'Bananas');

  insert into public.list_entries (household_id, text, note, created_by)
  values (home, 'Birthday candles', 'number 7', dev_id);
end $$;
