-- New accounts go back to following nobody. Follows already made stay.
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path to '' as $function$
begin
  insert into public.profiles (id, username, display_name)
  values (
    new.id,
    coalesce(new.raw_user_meta_data->>'username', 'scooper_' || left(new.id::text, 8)),
    coalesce(new.raw_user_meta_data->>'display_name', split_part(new.email, '@', 1))
  );
  return new;
end;
$function$;
