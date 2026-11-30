-- Household settings for predictions (M3 task 4; ADR 0007). Both are optional, with no default:
--   - household_size: the number of people, for starting estimates.
--   - time_zone: decides which day a purchase counts on, and today's date.
-- Members read them with the rest of their household (households_select) but still can't update
-- households directly (ADR 0003): update_household_settings is the only way to change them.
-- Personal data: how many people live in the household, and roughly where (its time zone).

alter table public.households
  add column household_size integer check (household_size between 1 and 20),
  add column time_zone text check (length(time_zone) between 1 and 100);

-- Save both settings of one of your households. Any member can. Null, or leaving one out,
-- clears it, so always send both.
--   P0002: not one of your households, whether or not it exists (checked first)
--   22023: not 1 to 20 people, or not a time zone we accept
-- An error changes neither setting.
create function public.update_household_settings(
  household uuid, people integer default null, zone text default null
) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if household is null or household not in (select private.user_household_ids()) then
    raise exception 'household % not found', household using errcode = 'P0002';
  end if;

  if people not between 1 and 20 then
    raise exception 'a household has 1 to 20 people' using errcode = '22023';
  end if;

  -- UTC, or a region name Postgres knows, such as America/Toronto. The pattern leaves out names
  -- that JavaScript, which calculates the predictions, may not know, such as
  -- posix/America/Toronto, localtime and Factory.
  if zone is not null and not (
    zone ~ '^(UTC|[A-Z][A-Za-z_]*(/[A-Z][A-Za-z0-9_+-]*)+)$'
    and exists (select 1 from pg_catalog.pg_timezone_names t where t.name = zone)
  ) then
    raise exception 'unknown time zone' using errcode = '22023';
  end if;

  update public.households h
  set household_size = people, time_zone = zone
  where h.id = household;
end $$;

revoke execute on function public.update_household_settings(uuid, integer, text)
  from public, anon, service_role;
grant execute on function public.update_household_settings(uuid, integer, text) to authenticated;
