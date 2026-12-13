create table public.community_post_likes (
  post_id uuid not null references public.community_posts (id) on delete cascade,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (post_id, user_id)
);

alter table public.community_post_likes enable row level security;
revoke all on table public.community_post_likes from anon, authenticated;
grant select on table public.community_post_likes to anon, authenticated;
grant insert (post_id), delete on table public.community_post_likes to authenticated;

create policy "Anyone can read likes on visible posts"
on public.community_post_likes for select
to anon, authenticated
using (
  exists (
    select 1 from public.community_posts post
    where post.id = post_id
  )
);

create policy "Users can like visible posts"
on public.community_post_likes for insert
to authenticated
with check (
  (select auth.uid()) = user_id
  and exists (
    select 1 from public.community_posts post
    where post.id = post_id
  )
);

create policy "Users can remove their own likes"
on public.community_post_likes for delete
to authenticated
using ((select auth.uid()) = user_id);

create table public.community_post_comments (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.community_posts (id) on delete cascade,
  author_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  author_username text not null,
  body text not null check (length(btrim(body)) between 1 and 1000),
  created_at timestamptz not null default now()
);

create index community_post_comments_post_created_idx
on public.community_post_comments (post_id, created_at);

alter table public.community_post_comments enable row level security;
revoke all on table public.community_post_comments from anon, authenticated;
grant select on table public.community_post_comments to anon, authenticated;
grant insert (post_id, body) on public.community_post_comments to authenticated;

create policy "Anyone can read comments on visible posts"
on public.community_post_comments for select
to anon, authenticated
using (
  exists (
    select 1 from public.community_posts post
    where post.id = post_id
  )
);

create policy "Users can comment on visible posts"
on public.community_post_comments for insert
to authenticated
with check (
  (select auth.uid()) = author_id
  and exists (
    select 1 from public.community_posts post
    where post.id = post_id
  )
);

create function public.set_community_comment_author()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  new.author_id := auth.uid();
  if new.author_id is null then
    raise exception 'Sign in is required to comment.' using errcode = '42501';
  end if;

  select profile.username
  into new.author_username
  from public.profiles as profile
  where profile.user_id = new.author_id;

  if new.author_username is null then
    raise exception 'A community author profile could not be found.';
  end if;

  return new;
end;
$$;

revoke all on function public.set_community_comment_author() from public, anon, authenticated;

create trigger set_community_comment_author_before_insert
before insert on public.community_post_comments
for each row execute function public.set_community_comment_author();

create function public.get_community_post_engagement(p_post_ids uuid[])
returns table (
  post_id uuid,
  likes_count bigint,
  comments_count bigint,
  liked_by_me boolean
)
language plpgsql
stable
security invoker
set search_path = ''
as $$
begin
  if cardinality(coalesce(p_post_ids, array[]::uuid[])) > 100 then
    raise exception 'Too many community posts requested.' using errcode = '22023';
  end if;

  return query
  select
    requested.post_id,
    like_counts.likes_count,
    comment_counts.comments_count,
    coalesce(like_counts.liked_by_me, false)
  from unnest(coalesce(p_post_ids, array[]::uuid[])) as requested(post_id)
  cross join lateral (
    select
      count(*) as likes_count,
      coalesce(bool_or(likes.user_id = (select auth.uid())), false) as liked_by_me
    from public.community_post_likes as likes
    where likes.post_id = requested.post_id
  ) as like_counts
  cross join lateral (
    select count(*) as comments_count
    from public.community_post_comments as comments
    where comments.post_id = requested.post_id
  ) as comment_counts;
end;
$$;

revoke all on function public.get_community_post_engagement(uuid[]) from public;
grant execute on function public.get_community_post_engagement(uuid[]) to anon, authenticated;
