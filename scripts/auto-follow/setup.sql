-- Every new account starts out following @talen, who made Scoop'd!.
-- This replaces the function that runs on each sign-up and makes the profile.
-- The id is the same as CREATOR_ID in src/constants/creator.js. It is used
-- instead of the username, which someone else could take if it were ever free.
-- Undo with undo.sql.
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path to '' as $function$
begin
  insert into public.profiles (id, username, display_name)
  values (
    new.id,
    coalesce(new.raw_user_meta_data->>'username', 'scooper_' || left(new.id::text, 8)),
    coalesce(new.raw_user_meta_data->>'display_name', split_part(new.email, '@', 1))
  );

  begin
    insert into public.follows (follower_id, following_id)
    values (new.id, '32b79b12-91c6-48b6-b499-31b5555b4e14');
  exception when others then
    -- A missing follow must never stop someone from signing up
    raise warning 'New member does not follow @talen: %', sqlerrm;
  end;

  return new;
end;
$function$;
