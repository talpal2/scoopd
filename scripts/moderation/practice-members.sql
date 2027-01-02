-- PRACTICE ONLY, never on live. Made-up members for the tests. Two for the privacy tests, with the
-- same password as privacy_ava: privacy_dora, an admin, and privacy_leo, who deletes
-- their account in the tests and is brought back each time with the same login.
create schema if not exists practice_only;

create or replace function practice_only.add_member(new_id uuid, new_username text, new_password text)
returns void language sql security definer set search_path = '' as $$
  insert into auth.users (
    instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
    raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
    confirmation_token, recovery_token, email_change, email_change_token_new
  ) values (
    '00000000-0000-0000-0000-000000000000', new_id, 'authenticated', 'authenticated',
    new_username || '@example.com', new_password, now(),
    '{"provider": "email", "providers": ["email"]}',
    jsonb_build_object('username', new_username, 'display_name', initcap(replace(new_username, '_', ' '))),
    now(), now(), '', '', '', ''
  );
  insert into auth.identities (user_id, provider_id, provider, identity_data, last_sign_in_at, created_at, updated_at)
  values (
    new_id, new_id::text, 'email',
    jsonb_build_object('sub', new_id, 'email', new_username || '@example.com', 'email_verified', true),
    now(), now(), now()
  );
$$;

create or replace function practice_only.bring_back_leo() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform practice_only.add_member(old.id, 'privacy_leo', old.encrypted_password);
  return null;
end;
$$;
revoke all on schema practice_only from public, anon, authenticated;
revoke all on all functions in schema practice_only from public, anon, authenticated;

select practice_only.add_member(gen_random_uuid(), name, (
  select encrypted_password from auth.users where email = 'privacy_ava@example.com'
)) from unnest(array['privacy_dora', 'privacy_leo']) as name;

-- For the robot check: the one whose scoop is reported, and who is blocked
select practice_only.add_member(gen_random_uuid(), 'robot_riley', (
  select encrypted_password from auth.users where email = 'robot_rae@example.com'
));

insert into public.admins (user_id) select id from public.profiles where username = 'privacy_dora';

-- Named to run last, after everything of theirs has been deleted
create trigger zz_bring_back_leo after delete on auth.users for each row
  when (old.email = 'privacy_leo@example.com') execute function practice_only.bring_back_leo();
