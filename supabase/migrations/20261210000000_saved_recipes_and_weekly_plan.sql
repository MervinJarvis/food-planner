create table public.recipe_favorites (
  user_id uuid not null references auth.users (id) on delete cascade,
  recipe_id text not null check (length(recipe_id) > 0),
  created_at timestamptz not null default now(),
  primary key (user_id, recipe_id)
);

alter table public.recipe_favorites enable row level security;
revoke all on table public.recipe_favorites from anon, authenticated;
grant select, insert, update, delete on table public.recipe_favorites to authenticated;

create policy "Users can read their own recipe favorites"
on public.recipe_favorites for select
to authenticated
using ((select auth.uid()) = user_id);

create policy "Users can add their own recipe favorites"
on public.recipe_favorites for insert
to authenticated
with check ((select auth.uid()) = user_id);

create policy "Users can update their own recipe favorites"
on public.recipe_favorites for update
to authenticated
using ((select auth.uid()) = user_id)
with check ((select auth.uid()) = user_id);

create policy "Users can remove their own recipe favorites"
on public.recipe_favorites for delete
to authenticated
using ((select auth.uid()) = user_id);

create table public.weekly_meal_plan (
  user_id uuid not null references auth.users (id) on delete cascade,
  recipe_id text not null check (length(recipe_id) > 0),
  planned_date date not null,
  meal_type text not null check (meal_type in ('breakfast', 'lunch', 'dinner')),
  servings integer not null check (servings between 1 and 12),
  created_at timestamptz not null default now(),
  primary key (user_id, recipe_id, planned_date, meal_type)
);

alter table public.weekly_meal_plan enable row level security;
revoke all on table public.weekly_meal_plan from anon, authenticated;
grant select, insert, update, delete on table public.weekly_meal_plan to authenticated;

create policy "Users can read their own weekly meal plan"
on public.weekly_meal_plan for select
to authenticated
using ((select auth.uid()) = user_id);

create policy "Users can add to their own weekly meal plan"
on public.weekly_meal_plan for insert
to authenticated
with check ((select auth.uid()) = user_id);

create policy "Users can update their own weekly meal plan"
on public.weekly_meal_plan for update
to authenticated
using ((select auth.uid()) = user_id)
with check ((select auth.uid()) = user_id);

create policy "Users can remove from their own weekly meal plan"
on public.weekly_meal_plan for delete
to authenticated
using ((select auth.uid()) = user_id);

create index weekly_meal_plan_user_date_idx
on public.weekly_meal_plan (user_id, planned_date);
