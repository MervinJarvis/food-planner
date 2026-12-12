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
  normalized_email := lower(btrim(new.email));

  if (raw_username is null or raw_username = '')
     and new.raw_app_meta_data ->> 'provider' = 'google' then
    raw_username := 'user_' || replace(new.id::text, '-', '');
  end if;

  compact_phone := regexp_replace(coalesce(raw_username, ''), '[\s().-]', '', 'g');
  normalized_username := case
    when compact_phone ~ '^\+?[0-9]+$' then compact_phone
    else raw_username
  end;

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
