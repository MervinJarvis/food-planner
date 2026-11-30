-- Support for the app changes that use the hardening migration.

-- 1. Show names in the "Blocked accounts" list (profiles are not readable by clients).
alter table public.user_blocks
  add column blocked_username text
  check (blocked_username is null or length(blocked_username) <= 60);

-- 2. Default pantry units changed for these ingredients in src/lib/pantry.ts.
--    Old rows in other units cannot be converted, so clear them (users re-add them).
delete from public.pantry_stock
where (ingredient_id = 'milk' and unit <> 'cup')
   or (ingredient_id = 'beef' and unit <> 'g')
   or (ingredient_id = 'steamed_or_raw_rice' and unit <> 'cup');
