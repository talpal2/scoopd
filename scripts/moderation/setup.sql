-- Blocking, reports about scoops and comments, admins, and deleting accounts.
-- Run on practice first, then on live. The matching function that the app calls is
-- supabase/functions/moderate, and undo.sql takes all of this away again.

begin;

-- ---------------------------------------------------------------- Admins
-- Who the admins are. Nobody can read or change this list from the app, admins
-- included: only from the Supabase dashboard (Table Editor > admins).
create table public.admins (
  user_id uuid primary key references auth.users (id) on delete cascade,
  created_at timestamptz not null default now()
);
alter table public.admins enable row level security;
revoke all on public.admins from anon, authenticated;
revoke insert, update, delete, truncate on public.admins from service_role;

-- @talen, by id, because a username could be taken by someone else one day
insert into public.admins (user_id)
select id from public.profiles where id = '32b79b12-91c6-48b6-b499-31b5555b4e14';

create function public.is_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.admins where user_id = (select auth.uid()));
$$;
revoke all on function public.is_admin() from public, anon;
grant execute on function public.is_admin() to authenticated;

-- ---------------------------------------------------------------- Blocking
create table public.blocks (
  blocker_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  blocked_id uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (blocker_id, blocked_id),
  check (blocker_id <> blocked_id)
);
create index blocks_blocked_id_idx on public.blocks (blocked_id);
alter table public.blocks enable row level security;
revoke all on public.blocks from anon, authenticated;
grant select, insert, delete on public.blocks to authenticated;
-- Only your own: nobody can look up who blocked them
create policy "See own blocks" on public.blocks for select to authenticated
  using (blocker_id = (select auth.uid()));
create policy "Block in own name" on public.blocks for insert to authenticated
  with check (blocker_id = (select auth.uid()));
create policy "Undo own blocks" on public.blocks for delete to authenticated
  using (blocker_id = (select auth.uid()));

-- Blocking ends following, both ways
create function public.unfollow_on_block() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.follows
  where (follower_id = new.blocker_id and following_id = new.blocked_id)
     or (follower_id = new.blocked_id and following_id = new.blocker_id);
  return null;
end;
$$;
revoke all on function public.unfollow_on_block() from public, anon, authenticated;
create trigger unfollow_on_block after insert on public.blocks
  for each row execute function public.unfollow_on_block();

-- Everyone the person asking has blocked or was blocked by. The rules below use it.
-- Admins still see people who blocked them, or someone could hide from the admins.
create function public.hidden_member_ids() returns uuid[]
language plpgsql stable security definer set search_path = '' as $$
begin
  -- The rules may ask, but not a person: the answer would show who blocked them
  if current_query() ilike '%hidden\_member\_ids%' then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  return array(
    select blocked_id from public.blocks where blocker_id = auth.uid()
    union
    select blocker_id from public.blocks where blocked_id = auth.uid() and not public.is_admin()
  );
end;
$$;
revoke all on function public.hidden_member_ids() from public, anon;
grant execute on function public.hidden_member_ids() to authenticated;

-- "As restrictive" means: on top of the rules that were already there
create policy "Hide blocked members" on public.profiles as restrictive for select to authenticated
  using (id <> all ((select public.hidden_member_ids())::uuid[]));
create policy "Hide blocked members" on public.check_ins as restrictive for select to authenticated
  using (user_id <> all ((select public.hidden_member_ids())::uuid[]));
create policy "Hide blocked members" on public.comments as restrictive for select to authenticated
  using (user_id <> all ((select public.hidden_member_ids())::uuid[]));
create policy "Hide blocked members" on public.reactions as restrictive for select to authenticated
  using (user_id <> all ((select public.hidden_member_ids())::uuid[]));
create policy "Hide blocked members" on public.user_badges as restrictive for select to authenticated
  using (user_id <> all ((select public.hidden_member_ids())::uuid[]));
create policy "Hide blocked members" on public.want_to_scoop as restrictive for select to authenticated
  using (user_id <> all ((select public.hidden_member_ids())::uuid[]));
create policy "Hide blocked members" on public.check_in_tags as restrictive for select to authenticated
  using (tagged_user_id <> all ((select public.hidden_member_ids())::uuid[]));
create policy "Hide blocked members" on public.check_in_mentions as restrictive for select to authenticated
  using (tagged_user_id <> all ((select public.hidden_member_ids())::uuid[]));
create policy "Hide blocked members" on public.comment_tags as restrictive for select to authenticated
  using (tagged_user_id <> all ((select public.hidden_member_ids())::uuid[]));
create policy "Hide blocked members" on public.follows as restrictive for select to authenticated
  using (
    follower_id <> all ((select public.hidden_member_ids())::uuid[])
    and following_id <> all ((select public.hidden_member_ids())::uuid[])
  );

-- Nobody can follow, comment on or react to someone they can't see
create policy "No following blocked members" on public.follows as restrictive for insert to authenticated
  with check (following_id <> all ((select public.hidden_member_ids())::uuid[]));
create policy "Only on scoops they can see" on public.comments as restrictive for insert to authenticated
  with check (exists (select 1 from public.check_ins c where c.id = checkin_id));
create policy "Only on scoops they can see" on public.reactions as restrictive for insert to authenticated
  with check (exists (select 1 from public.check_ins c where c.id = checkin_id));

-- The names behind your own blocks, which the rules above hide everywhere else
create function public.my_blocked_members()
returns table (id uuid, username text, display_name text, avatar_url text)
language sql stable security definer set search_path = '' as $$
  select p.id, p.username, p.display_name, p.avatar_url
  from public.blocks b join public.profiles p on p.id = b.blocked_id
  where b.blocker_id = (select auth.uid())
  order by b.created_at desc, p.id;
$$;
revoke all on function public.my_blocked_members() from public, anon;
grant execute on function public.my_blocked_members() to authenticated;

-- ---------------------------------------------------------------- Reports
-- They join the shop, bug and idea reports, so the same hourly check emails them.
-- It puts `kind` in the subject, which is why these two are written out in words.
alter table public.reports
  add column checkin_id uuid references public.check_ins (id) on delete cascade,
  add column comment_id uuid references public.comments (id) on delete cascade;
alter table public.reports drop constraint reports_kind_check;
alter table public.reports add constraint reports_kind_check check (kind in (
  'closed', 'renamed', 'wrong_address', 'duplicate', 'other_shop', 'bug', 'idea',
  'Reported scoop', 'Reported comment'
));
alter table public.reports add constraint reports_target_check check (
  (kind = 'Reported scoop') = (checkin_id is not null)
  and (kind = 'Reported comment') = (comment_id is not null)
);
-- One open report per person for each scoop or comment
create unique index reports_one_per_scoop on public.reports (user_id, checkin_id) where not is_done;
create unique index reports_one_per_comment on public.reports (user_id, comment_id) where not is_done;
create index reports_checkin_id_idx on public.reports (checkin_id);
create index reports_comment_id_idx on public.reports (comment_id);
grant insert (checkin_id, comment_id) on public.reports to authenticated;
create policy "Only about what they can see" on public.reports as restrictive for insert to authenticated
  with check (
    (checkin_id is null or exists (select 1 from public.check_ins c where c.id = checkin_id))
    and (comment_id is null or exists (select 1 from public.comments c where c.id = comment_id))
  );

-- ---------------------------------------------------------------- What admins can do
create function public.admin_reports()
returns table (
  id uuid, kind text, note text, created_at timestamptz, reporter text,
  checkin_id uuid, comment_id uuid,
  author_id uuid, author_username text, author_is_admin boolean,
  words text, photo_url text, flavor text, shop text
)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_admin() then
    raise exception 'Admins only' using errcode = '42501';
  end if;
  return query
    select r.id, r.kind, r.note, r.created_at, sender.username,
      r.checkin_id, r.comment_id, author.id, author.username,
      exists (select 1 from public.admins a where a.user_id = author.id),
      case when r.comment_id is null then s.comment else c.body end,
      case when r.comment_id is null then s.photo_url end,
      coalesce(s.flavor_breakdown -> 'items' -> 0 ->> 'name', f.name), m.name
    from public.reports r
    left join public.comments c on c.id = r.comment_id
    join public.check_ins s on s.id = coalesce(r.checkin_id, c.checkin_id)
    join public.profiles author on author.id = coalesce(c.user_id, s.user_id)
    left join public.profiles sender on sender.id = r.user_id
    left join public.flavors f on f.id = s.flavor_id
    left join public.makers m on m.id = f.maker_id
    where not r.is_done
    order by r.created_at desc, r.id;
end;
$$;
revoke all on function public.admin_reports() from public, anon;
grant execute on function public.admin_reports() to authenticated;

-- "Keep it": closes every open report about the same scoop or comment
create function public.admin_keep_reported(report_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then
    raise exception 'Admins only' using errcode = '42501';
  end if;
  update public.reports r set is_done = true
  from public.reports picked
  where picked.id = report_id
    and (r.checkin_id = picked.checkin_id or r.comment_id = picked.comment_id);
end;
$$;
revoke all on function public.admin_keep_reported(uuid) from public, anon;
grant execute on function public.admin_keep_reported(uuid) to authenticated;

-- The rest is only for the `moderate` function, which deletes the photos first and
-- passes on who is asking (`actor`) after checking their login. No member can call
-- these, and each one checks the admin list itself.

-- Your own account, or anyone's for an admin. Never an admin's: take them off the
-- list first, so nobody can lose the last admin by mistake.
create function public.may_delete_account(actor uuid, target uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select actor is not null
    and exists (select 1 from public.profiles where id = target)
    and not exists (select 1 from public.admins where user_id = target)
    and (actor = target or exists (select 1 from public.admins where user_id = actor));
$$;

-- Deleting gets a minute instead of the usual 8 seconds, so that a busy moment doesn't
-- stop it after the photos are already gone
create function public.delete_account(actor uuid, target uuid) returns void
language plpgsql security definer set search_path = '' set statement_timeout = '60s' as $$
begin
  if public.may_delete_account(actor, target) is not true then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  -- Everything of theirs goes along with it
  delete from auth.users where id = target;
end;
$$;

-- Without this, every deleted scoop means reading through all comments
create index comments_checkin_id_idx on public.comments (checkin_id);

-- What a report is about. Nothing if the person asking isn't an admin.
create function public.reported_content(actor uuid, report_id uuid)
returns table (author_id uuid, photo_url text)
language sql stable security definer set search_path = '' as $$
  select coalesce(c.user_id, s.user_id), s.photo_url
  from public.reports r
  left join public.comments c on c.id = r.comment_id
  left join public.check_ins s on s.id = r.checkin_id
  where r.id = report_id
    and coalesce(c.id, s.id) is not null
    and exists (select 1 from public.admins where user_id = actor);
$$;

create function public.remove_reported(actor uuid, report_id uuid) returns void
language plpgsql security definer set search_path = '' set statement_timeout = '60s' as $$
declare
  target public.reports;
begin
  if not exists (select 1 from public.admins where user_id = actor) then
    raise exception 'Admins only' using errcode = '42501';
  end if;
  select * into target from public.reports where id = report_id;
  -- The reports about it go along with it
  delete from public.comments where id = target.comment_id;
  delete from public.check_ins where id = target.checkin_id;
end;
$$;

revoke all on function public.may_delete_account(uuid, uuid), public.delete_account(uuid, uuid),
  public.reported_content(uuid, uuid), public.remove_reported(uuid, uuid)
  from public, anon, authenticated;
grant execute on function public.may_delete_account(uuid, uuid), public.delete_account(uuid, uuid),
  public.reported_content(uuid, uuid), public.remove_reported(uuid, uuid)
  to service_role;

commit;
