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

  -- A few weeks of milk purchases, so predictions have history to show in M3.
  insert into public.restock_events (household_id, item_id, bought_at)
  select home, i.id, now() - make_interval(days => d)
  from public.items i, unnest(array[28, 21, 15, 8]) as d
  where i.household_id = home and i.name = 'Milk (2%)';

  insert into public.list_entries (household_id, item_id, text, source, created_by)
  select home, i.id, null, 'manual', dev_id from public.items i
  where i.household_id = home and i.name in ('Milk (2%)', 'Bananas');

  insert into public.list_entries (household_id, text, note, created_by)
  values (home, 'Birthday candles', 'number 7', dev_id);
end $$;
