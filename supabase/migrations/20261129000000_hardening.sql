-- Hardening migration: usernames, pantry RPCs, login rate limiting,
-- community safety (reports, blocks, rate limit, ownership checks).
-- Review before applying. Constraints marked NOT VALID only apply to new rows;
-- run `alter table ... validate constraint ...` once existing data is clean.

-------------------------------------------------------------------------------
-- 1. Profiles: normalize usernames server-side (same rules as the app) so a
--    direct call to the Auth API cannot create "+91 98 76..." style duplicates.
-------------------------------------------------------------------------------
create or replace function public.create_profile_for_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  raw_username text;
  compact_phone text;
  normalized_username text;
  normalized_email text;
begin
  raw_username := lower(btrim(new.raw_user_meta_data ->> 'username'));
  compact_phone := regexp_replace(coalesce(raw_username, ''), '[\s().-]', '', 'g');
  normalized_username := case
    when compact_phone ~ '^\+?[0-9]+$' then compact_phone
    else raw_username
  end;
  normalized_email := lower(btrim(new.email));

  if normalized_username is null or normalized_username = '' then
    raise exception 'A username is required.';
  end if;
  if normalized_email is null or normalized_email = '' then
    raise exception 'An email address is required.';
  end if;

  insert into public.profiles (user_id, username, email)
  values (new.id, normalized_username, normalized_email);
  return new;
end;
$$;

alter table public.profiles
  add constraint profiles_username_normalized
  check (username = lower(btrim(username)) and length(username) between 3 and 40)
  not valid;

revoke all on function public.create_profile_for_new_user() from public, anon, authenticated;
revoke all on function public.sync_profile_email() from public, anon, authenticated;

-- Let signed-in users read their OWN username (the app currently reads it from
-- user_metadata, which users can edit themselves).
grant select (user_id, username) on public.profiles to authenticated;
create policy "Users can read their own profile"
on public.profiles for select
to authenticated
using ((select auth.uid()) = user_id);

-------------------------------------------------------------------------------
-- 2. Pantry: sane limits + atomic per-item RPCs (no more replace-everything).
-------------------------------------------------------------------------------
alter table public.pantry_stock
  add constraint pantry_stock_sane_values
  check (quantity <= 1000000 and length(ingredient_id) <= 64);

create or replace function public.replace_my_pantry(p_items jsonb)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  current_user_id uuid := auth.uid();
begin
  if current_user_id is null then
    raise exception 'Authentication is required.' using errcode = '42501';
  end if;
  if jsonb_typeof(p_items) is distinct from 'array' then
    raise exception 'Pantry items must be an array.' using errcode = '22023';
  end if;
  if jsonb_array_length(p_items) > 500 then
    raise exception 'Too many pantry items.' using errcode = '22023';
  end if;

  delete from public.pantry_stock where user_id = current_user_id;

  insert into public.pantry_stock (user_id, ingredient_id, quantity, unit)
  select current_user_id, item.ingredient_id, item.quantity, item.unit
  from jsonb_to_recordset(p_items) as item(
    ingredient_id text,
    quantity double precision,
    unit text
  );
end;
$$;

-- Add to stock (atomic, safe with two devices).
create function public.add_pantry_item(
  p_ingredient_id text,
  p_quantity double precision,
  p_unit text
)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  current_user_id uuid := auth.uid();
begin
  if current_user_id is null then
    raise exception 'Authentication is required.' using errcode = '42501';
  end if;
  if p_quantity is null or p_quantity <= 0 then
    raise exception 'Quantity must be greater than zero.' using errcode = '22023';
  end if;

  insert into public.pantry_stock (user_id, ingredient_id, quantity, unit)
  values (current_user_id, p_ingredient_id, p_quantity, p_unit)
  on conflict (user_id, ingredient_id) do update
    set quantity = public.pantry_stock.quantity + excluded.quantity;
end;
$$;

-- Set an exact amount; 0 removes the item.
create function public.set_pantry_item(
  p_ingredient_id text,
  p_quantity double precision,
  p_unit text
)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  current_user_id uuid := auth.uid();
begin
  if current_user_id is null then
    raise exception 'Authentication is required.' using errcode = '42501';
  end if;
  if p_quantity is null or p_quantity < 0 then
    raise exception 'Quantity must not be negative.' using errcode = '22023';
  end if;

  if p_quantity = 0 then
    delete from public.pantry_stock
    where user_id = current_user_id and ingredient_id = p_ingredient_id;
  else
    insert into public.pantry_stock (user_id, ingredient_id, quantity, unit)
    values (current_user_id, p_ingredient_id, p_quantity, p_unit)
    on conflict (user_id, ingredient_id) do update
      set quantity = excluded.quantity, unit = excluded.unit;
  end if;
end;
$$;

-- "Cooked this": deduct several ingredients atomically, failing on shortage.
-- p_items: [{"ingredient_id": "tomato", "quantity": 0.3}, ...] in PANTRY units.
create function public.consume_pantry_items(p_items jsonb)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  current_user_id uuid := auth.uid();
  shortage text;
begin
  if current_user_id is null then
    raise exception 'Authentication is required.' using errcode = '42501';
  end if;
  if jsonb_typeof(p_items) is distinct from 'array' or jsonb_array_length(p_items) > 100 then
    raise exception 'Invalid items.' using errcode = '22023';
  end if;

  -- Lock this user's rows so concurrent cooks cannot double-spend stock.
  perform 1 from public.pantry_stock where user_id = current_user_id for update;

  with needed as (
    select ingredient_id, sum(quantity) as quantity
    from jsonb_to_recordset(p_items) as i(ingredient_id text, quantity double precision)
    group by ingredient_id
  )
  select string_agg(n.ingredient_id, ', ') into shortage
  from needed n
  left join public.pantry_stock s
    on s.user_id = current_user_id and s.ingredient_id = n.ingredient_id
  where s.quantity is null or s.quantity + 1e-9 < n.quantity;

  if shortage is not null then
    raise exception 'Not enough stock for: %', shortage using errcode = 'P0001';
  end if;

  -- Fully used items are deleted first (the quantity > 0 check forbids zero).
  with needed as (
    select ingredient_id, sum(quantity) as quantity
    from jsonb_to_recordset(p_items) as i(ingredient_id text, quantity double precision)
    group by ingredient_id
  )
  delete from public.pantry_stock s
  using needed n
  where s.user_id = current_user_id
    and s.ingredient_id = n.ingredient_id
    and s.quantity - n.quantity <= 1e-9;

  with needed as (
    select ingredient_id, sum(quantity) as quantity
    from jsonb_to_recordset(p_items) as i(ingredient_id text, quantity double precision)
    group by ingredient_id
  )
  update public.pantry_stock s
  set quantity = s.quantity - n.quantity
  from needed n
  where s.user_id = current_user_id
    and s.ingredient_id = n.ingredient_id;
end;
$$;

revoke all on function public.add_pantry_item(text, double precision, text) from public, anon;
revoke all on function public.set_pantry_item(text, double precision, text) from public, anon;
revoke all on function public.consume_pantry_items(jsonb) from public, anon;
grant execute on function public.add_pantry_item(text, double precision, text) to authenticated;
grant execute on function public.set_pantry_item(text, double precision, text) to authenticated;
grant execute on function public.consume_pantry_items(jsonb) to authenticated;

-------------------------------------------------------------------------------
-- 3. Login rate limiting (used only by the login-with-username edge function).
-------------------------------------------------------------------------------
create table public.login_attempts (
  key text primary key,
  attempts integer not null,
  window_start timestamptz not null
);
create index login_attempts_window_idx on public.login_attempts (window_start);
alter table public.login_attempts enable row level security;
revoke all on table public.login_attempts from anon, authenticated;

create function public.register_login_attempt(
  p_key text,
  p_max integer,
  p_window interval
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_attempts integer;
begin
  delete from public.login_attempts where window_start < now() - interval '1 day';

  insert into public.login_attempts as la (key, attempts, window_start)
  values (p_key, 1, now())
  on conflict (key) do update
    set attempts = case
          when la.window_start < now() - p_window then 1
          else la.attempts + 1
        end,
        window_start = case
          when la.window_start < now() - p_window then now()
          else la.window_start
        end
  returning attempts into v_attempts;

  return v_attempts <= p_max;
end;
$$;

create function public.clear_login_attempts(p_key text)
returns void
language sql
security definer
set search_path = ''
as $$
  delete from public.login_attempts where key = p_key;
$$;

revoke all on function public.register_login_attempt(text, integer, interval) from public, anon, authenticated;
revoke all on function public.clear_login_attempts(text) from public, anon, authenticated;
grant execute on function public.register_login_attempt(text, integer, interval) to service_role;
grant execute on function public.clear_login_attempts(text) to service_role;

-------------------------------------------------------------------------------
-- 4. Community: ownership, safety, moderation.
-------------------------------------------------------------------------------

-- An image path must live in the author's own folder.
alter table public.community_posts
  add constraint community_posts_image_path_owner
  check (
    image_path is null
    or (image_path like author_id::text || '/%' and image_path not like '%..%')
  )
  not valid;

-- Admin takedown flag (set via service role / SQL editor only).
alter table public.community_posts
  add column hidden boolean not null default false;

-- Clients may only supply content columns.
revoke insert on table public.community_posts from authenticated;
grant insert (body, dish_name, image_path) on table public.community_posts to authenticated;

create table public.user_blocks (
  blocker_id uuid not null references auth.users (id) on delete cascade,
  blocked_id uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (blocker_id, blocked_id),
  check (blocker_id <> blocked_id)
);
alter table public.user_blocks enable row level security;
revoke all on table public.user_blocks from anon, authenticated;
grant select, insert, delete on table public.user_blocks to authenticated;

create policy "Users can read their own blocks"
on public.user_blocks for select to authenticated
using ((select auth.uid()) = blocker_id);
create policy "Users can block others"
on public.user_blocks for insert to authenticated
with check ((select auth.uid()) = blocker_id);
create policy "Users can unblock"
on public.user_blocks for delete to authenticated
using ((select auth.uid()) = blocker_id);

create table public.post_reports (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.community_posts (id) on delete cascade,
  reporter_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  reason text not null check (length(btrim(reason)) between 1 and 500),
  created_at timestamptz not null default now(),
  unique (post_id, reporter_id)
);
alter table public.post_reports enable row level security;
revoke all on table public.post_reports from anon, authenticated;
grant insert (post_id, reason) on table public.post_reports to authenticated;
-- No select policy: reporters cannot read reports; moderators use the service role.
create policy "Users can report posts"
on public.post_reports for insert to authenticated
with check ((select auth.uid()) = reporter_id);

-- Feed visibility: hide takedowns, and hide posts by authors the viewer blocked.
drop policy "Anyone can read community posts" on public.community_posts;
create policy "Anonymous users can read visible posts"
on public.community_posts for select to anon
using (not hidden);
create policy "Signed-in users can read visible, unblocked posts"
on public.community_posts for select to authenticated
using (
  not hidden
  and not exists (
    select 1 from public.user_blocks b
    where b.blocker_id = (select auth.uid()) and b.blocked_id = author_id
  )
);

-- Simple spam guard: 10 posts per hour per user.
create function public.limit_community_post_rate()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (
    select count(*) from public.community_posts
    where author_id = auth.uid() and created_at > now() - interval '1 hour'
  ) >= 10 then
    raise exception 'You are posting too quickly. Please try again later.' using errcode = 'P0001';
  end if;
  return new;
end;
$$;
revoke all on function public.limit_community_post_rate() from public, anon, authenticated;
create trigger set_community_post_zz_rate_limit
before insert on public.community_posts
for each row execute function public.limit_community_post_rate();

-- Public bucket URLs work without a SELECT policy; this one only allowed
-- anyone to LIST every file in the bucket.
drop policy if exists "Anyone can view community images" on storage.objects;
