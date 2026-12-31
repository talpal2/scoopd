-- Mentions in a scoop's own comment: who it names with an @username. They are
-- separate from check_in_tags, the friends someone had the scoop with.
-- Run once per Supabase project, after scripts/comment-tags/setup.sql, and before
-- the app that reads this table goes live. Undo with undo.sql.

-- The id is the key for the same reason as in comment_tags: with the two other ids
-- as the key, Supabase finds two ways from a scoop to a profile and the Feed stops
-- loading.
create table public.check_in_mentions (
  id uuid primary key default gen_random_uuid(),
  checkin_id uuid not null references public.check_ins (id) on delete cascade,
  tagged_user_id uuid not null references public.profiles (id) on delete cascade,
  -- As it is written in the comment, so the link still works after a rename
  username text not null,
  created_at timestamptz not null default now(),
  unique (checkin_id, tagged_user_id)
);
create index check_in_mentions_tagged_user_id_created
  on public.check_in_mentions (tagged_user_id, created_at desc);

-- Members only read it. The function below is the only thing that changes it.
alter table public.check_in_mentions enable row level security;
revoke all on public.check_in_mentions from anon, authenticated;
grant select on public.check_in_mentions to authenticated;
create policy "Read scoop mentions" on public.check_in_mentions
  for select to authenticated using (true);

-- Keeps the mentions the same as the @usernames in the comment, also after an edit.
-- Someone already mentioned stays as they are, so an edit never notifies them again.
-- What counts as an @username must match TAG_PATTERN in src/lib/commentTags.js.
create function public.sync_check_in_mentions() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  names text[];
begin
  select coalesce(array_agg(lower(tag.words[2])), '{}') into names
    from regexp_matches(new.comment, '(^|[^A-Za-z0-9_@])@([A-Za-z0-9_]+)', 'g') as tag (words);

  delete from public.check_in_mentions m
    where m.checkin_id = new.id and lower(m.username) <> all (names);

  insert into public.check_in_mentions (checkin_id, tagged_user_id, username)
  select new.id, p.id, p.username
  from public.profiles p
  where lower(p.username) = any (names)
    and public.are_mutual_follows(new.user_id, p.id)
  on conflict do nothing;
  return null;
end;
$$;
revoke all on function public.sync_check_in_mentions() from public, anon, authenticated;

create trigger sync_check_in_mentions after insert or update of comment on public.check_ins
  for each row execute function public.sync_check_in_mentions();
create trigger send_push_notification after insert on public.check_in_mentions
  for each row execute function public.send_push_notification();
