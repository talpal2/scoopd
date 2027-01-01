-- Scoop! reactions on comments.
-- Run once per Supabase project, after scripts/moderation/setup.sql, and before the
-- app that reads this table goes live. Where phone notifications were set up before
-- this, run the newest send_push_notification() from scripts/push/setup.sql first
-- (as "create or replace"), so it knows this table. Undo with undo.sql.

begin;

-- The id is the key for the same reason as in comment_tags: with the two other ids
-- as the key, Supabase finds two ways from a comment to a profile and the Feed stops
-- loading.
create table public.comment_reactions (
  id uuid primary key default gen_random_uuid(),
  comment_id uuid not null references public.comments (id) on delete cascade,
  user_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  unique (comment_id, user_id)
);
create index comment_reactions_user_id_idx on public.comment_reactions (user_id);

alter table public.comment_reactions enable row level security;
revoke all on public.comment_reactions from anon, authenticated;
grant select, delete on public.comment_reactions to authenticated;
-- Not created_at, so nobody can choose when it seems to have happened
grant insert (comment_id, user_id) on public.comment_reactions to authenticated;

create policy "Read comment reactions" on public.comment_reactions
  for select to authenticated using (true);
create policy "React in own name" on public.comment_reactions
  for insert to authenticated with check (user_id = (select auth.uid()));
create policy "Take back own reactions" on public.comment_reactions
  for delete to authenticated using (user_id = (select auth.uid()));

-- Blocking works here as it does for a Scoop! on a scoop. Both the comment and the
-- scoop it's on have to be ones they can see.
create policy "Hide blocked members" on public.comment_reactions as restrictive for select to authenticated
  using (user_id <> all ((select public.hidden_member_ids())::uuid[]));
create policy "Only on comments they can see" on public.comment_reactions as restrictive for insert to authenticated
  with check (exists (
    select 1 from public.comments c join public.check_ins s on s.id = c.checkin_id
    where c.id = comment_id
  ));

create trigger send_push_notification after insert on public.comment_reactions
  for each row execute function public.send_push_notification();

commit;
