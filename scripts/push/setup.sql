-- Phone notifications: who turned them on, and what sends one.
-- Run once per Supabase project, after deploying supabase/functions/send-push.
-- Then follow scripts/push/README.md to store the project's own address.
-- Undo with undo.sql.
create extension if not exists pg_net;

-- One row per device that turned notifications on
create table public.push_subscriptions (
  endpoint text primary key check (
    char_length(endpoint) <= 2000
    -- Only the real notification services of Apple, Google, Mozilla and Microsoft
    and endpoint ~ '^https://([a-z0-9-]+\.)*(push\.apple\.com|fcm\.googleapis\.com|push\.services\.mozilla\.com|notify\.windows\.com)/'
  ),
  user_id uuid not null references public.profiles (id) on delete cascade,
  p256dh text not null check (char_length(p256dh) <= 200),
  auth text not null check (char_length(auth) <= 100),
  created_at timestamptz not null default now()
);
create index push_subscriptions_user_id on public.push_subscriptions (user_id);

alter table public.push_subscriptions enable row level security;
revoke all on public.push_subscriptions from anon, authenticated;
grant select, delete on public.push_subscriptions to authenticated;
grant select, delete on public.push_subscriptions to service_role;

create policy "See own devices" on public.push_subscriptions
  for select to authenticated using ((select auth.uid()) = user_id);
create policy "Remove own devices" on public.push_subscriptions
  for delete to authenticated using ((select auth.uid()) = user_id);

-- A function rather than a plain insert, so a shared phone moves to whoever
-- turned notifications on last instead of keeping the earlier member's.
create function public.save_push_subscription(p_endpoint text, p_p256dh text, p_auth text)
returns void
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then
    raise exception 'Log in first';
  end if;
  insert into public.push_subscriptions (endpoint, user_id, p256dh, auth)
  values (p_endpoint, auth.uid(), p_p256dh, p_auth)
  on conflict (endpoint) do update
    set user_id = excluded.user_id, p256dh = excluded.p256dh, auth = excluded.auth;
end;
$$;
revoke all on function public.save_push_subscription(text, text, text) from public, anon;
grant execute on function public.save_push_subscription(text, text, text) to authenticated;

-- Which kinds each member wants, on all their devices. No row means all of them.
create table public.push_preferences (
  user_id uuid primary key default auth.uid() references public.profiles (id) on delete cascade,
  comments boolean not null default true,
  tags boolean not null default true,
  follows boolean not null default true,
  reactions boolean not null default true
);
alter table public.push_preferences enable row level security;
revoke all on public.push_preferences from anon, authenticated;
grant select, insert, update on public.push_preferences to authenticated;
create policy "Manage own notification types" on public.push_preferences
  for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

-- When each repeatable event last sent a notification, so tapping Scoop! or
-- Follow on and off doesn't buzz someone over and over. Nobody reads this directly.
create table public.push_recent (
  user_id uuid not null references public.profiles (id) on delete cascade,
  event text not null,
  sent_at timestamptz not null default now(),
  primary key (user_id, event)
);
alter table public.push_recent enable row level security;
revoke all on public.push_recent from anon, authenticated;

-- The keys that prove a notification came from Scoop'd live in the Vault. The
-- send-push function makes them on its first run, so no person handles them.
select vault.create_secret(gen_random_uuid()::text || gen_random_uuid()::text, 'push_caller_secret');

create function public.get_push_keys() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_object_agg(name, decrypted_secret)
  from vault.decrypted_secrets
  where name in ('push_public_key', 'push_private_key', 'push_caller_secret');
$$;

create function public.save_push_keys(p_public text, p_private text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform pg_advisory_xact_lock(hashtext('save_push_keys'));
  -- Replacing the keys would silently turn off every device, so never do it
  if exists (select 1 from vault.secrets where name = 'push_public_key') then
    return;
  end if;
  perform vault.create_secret(p_public, 'push_public_key');
  perform vault.create_secret(p_private, 'push_private_key');
end;
$$;
revoke all on function public.get_push_keys() from public, anon, authenticated;
revoke all on function public.save_push_keys(text, text) from public, anon, authenticated;
grant execute on function public.get_push_keys() to service_role;
grant execute on function public.save_push_keys(text, text) to service_role;

-- Phones need the public half to turn notifications on. It is not a secret.
create function public.get_push_public_key() returns text
language sql stable security definer set search_path = '' as $$
  select decrypted_secret from vault.decrypted_secrets where name = 'push_public_key';
$$;
revoke all on function public.get_push_public_key() from public, anon;
grant execute on function public.get_push_public_key() to authenticated;

-- Runs after each new comment, tag, follow and reaction. The wording follows
-- the bell's (src/components/NotificationsMenu.jsx).
create function public.send_push_notification() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  recipient uuid;
  actor uuid;
  scoop_id uuid;
  flavor text;
  actor_name text;
  message jsonb;
  event_key text;
  function_url text;
  caller_secret text;
begin
  if tg_table_name = 'follows' then
    actor := new.follower_id;
    recipient := new.following_id;
    event_key := 'follow-' || actor;
  else
    scoop_id := new.checkin_id;
    select c.user_id, coalesce(c.flavor_breakdown -> 'items' -> 0 ->> 'name', f.name)
      into recipient, flavor
      from public.check_ins c
      left join public.flavors f on f.id = c.flavor_id
      where c.id = scoop_id;
    if tg_table_name = 'check_in_tags' then
      -- Only a scoop's owner can add tags, so the owner is who tagged you
      actor := recipient;
      recipient := new.tagged_user_id;
      event_key := 'tag-' || scoop_id;
    else
      actor := new.user_id;
      event_key := case tg_table_name when 'comments' then 'comment-' || new.id
        else 'reaction-' || scoop_id || '-' || actor end;
    end if;
  end if;

  if recipient is null or recipient = actor
    or not exists (select 1 from public.push_subscriptions s where s.user_id = recipient)
  then
    return null;
  end if;

  if exists (
    select 1 from public.push_preferences p
    where p.user_id = recipient and not case tg_table_name
      when 'comments' then p.comments
      when 'check_in_tags' then p.tags
      when 'follows' then p.follows
      else p.reactions end
  ) then
    return null;
  end if;

  if tg_table_name <> 'comments' then
    insert into public.push_recent as r (user_id, event) values (recipient, event_key)
      on conflict (user_id, event) do update set sent_at = now()
      where r.sent_at < now() - interval '1 day';
    if not found then return null; end if;
  end if;

  select '@' || coalesce(nullif(p.username, ''), nullif(p.display_name, ''), 'scooper')
    into actor_name from public.profiles p where p.id = actor;
  actor_name := coalesce(actor_name, 'Someone');

  message := case tg_table_name
    when 'comments' then jsonb_build_object(
      'title', actor_name || ' commented on ' || coalesce(flavor, 'your scoop'),
      'body', left(trim(to_jsonb(new) ->> 'body'), 200))
    when 'check_in_tags' then jsonb_build_object(
      'title', actor_name || ' tagged you in their scoop', 'body', coalesce(flavor, ''))
    when 'follows' then jsonb_build_object(
      'title', actor_name || ' started following you', 'body', 'Tap to see their profile')
    else jsonb_build_object(
      'title', actor_name || ' gave you a Scoop!', 'body', coalesce(flavor, ''))
  end || jsonb_build_object(
    'tag', event_key,
    'url', case when scoop_id is null then '/?person=' || actor else '/?scoop=' || scoop_id end
  );

  select decrypted_secret into function_url
    from vault.decrypted_secrets where name = 'push_function_url';
  select decrypted_secret into caller_secret
    from vault.decrypted_secrets where name = 'push_caller_secret';
  if function_url is null then return null; end if;

  -- Sent in the background once the comment, tag, follow or reaction is saved
  perform net.http_post(
    url := function_url,
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-push-secret', caller_secret),
    body := jsonb_build_object('user_id', recipient, 'message', message)
  );
  return null;
exception when others then
  -- A notification must never stop someone from commenting, tagging or following
  raise warning 'Push notification not sent: %', sqlerrm;
  return null;
end;
$$;
revoke all on function public.send_push_notification() from public, anon, authenticated;

create trigger send_push_notification after insert on public.comments
  for each row execute function public.send_push_notification();
create trigger send_push_notification after insert on public.check_in_tags
  for each row execute function public.send_push_notification();
create trigger send_push_notification after insert on public.follows
  for each row execute function public.send_push_notification();
create trigger send_push_notification after insert on public.reactions
  for each row execute function public.send_push_notification();
