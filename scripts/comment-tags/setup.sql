-- Tags in comments: who each comment names with an @username.
-- Run once per Supabase project, after scripts/push/setup.sql, and before the
-- app that reads this table goes live. Undo with undo.sql.

-- The id is the key on purpose. With comment_id and tagged_user_id as the key,
-- Supabase would see two ways from a comment to a profile, and the Feed's
-- comments (profiles (username)) would stop loading.
create table public.comment_tags (
  id uuid primary key default gen_random_uuid(),
  comment_id uuid not null references public.comments (id) on delete cascade,
  tagged_user_id uuid not null references public.profiles (id) on delete cascade,
  -- As it is written in the comment, so the link still works after a rename
  username text not null,
  created_at timestamptz not null default now(),
  unique (comment_id, tagged_user_id)
);
create index comment_tags_tagged_user_id_created on public.comment_tags (tagged_user_id, created_at desc);

-- Members only read it. The function below is the only thing that adds tags.
alter table public.comment_tags enable row level security;
revoke all on public.comment_tags from anon, authenticated;
grant select on public.comment_tags to authenticated;
create policy "Read comment tags" on public.comment_tags
  for select to authenticated using (true);

-- Finds the @usernames in a new comment. Same rule as tagging in a scoop: only
-- people who follow each other. Any other @name stays plain text. What counts as
-- an @username must match TAG_PATTERN in src/lib/commentTags.js.
create function public.add_comment_tags() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.comment_tags (comment_id, tagged_user_id, username)
  select new.id, p.id, p.username
  from public.profiles p
  where lower(p.username) in (
      select lower(tag.words[2])
      from regexp_matches(new.body, '(^|[^A-Za-z0-9_@])@([A-Za-z0-9_]+)', 'g') as tag (words)
    )
    and public.are_mutual_follows(new.user_id, p.id)
  on conflict do nothing;
  return null;
end;
$$;
revoke all on function public.add_comment_tags() from public, anon, authenticated;

create trigger add_comment_tags after insert on public.comments
  for each row execute function public.add_comment_tags();
create trigger send_push_notification after insert on public.comment_tags
  for each row execute function public.send_push_notification();
