-- Takes away blocking, scoop and comment reports, admins and account deletion.
-- Put the app back to the version before them first. Blocks and the reports about
-- scoops and comments are deleted; anything an admin or member deleted stays deleted.
-- Delete the `moderate` function in Supabase under Edge Functions as well.
begin;
do $$
declare
  t text;
begin
  foreach t in array array['profiles', 'check_ins', 'comments', 'reactions', 'user_badges',
    'want_to_scoop', 'check_in_tags', 'check_in_mentions', 'comment_tags', 'comment_reactions', 'follows']
  loop
    execute format('drop policy if exists "Hide blocked members" on public.%I', t);
  end loop;
end $$;
drop policy if exists "No following blocked members" on public.follows;
drop policy if exists "Only on scoops they can see" on public.comments;
drop policy if exists "Only on scoops they can see" on public.reactions;
drop policy if exists "Only about what they can see" on public.reports;

drop function if exists public.remove_reported(uuid, uuid), public.reported_content(uuid, uuid),
  public.delete_account(uuid, uuid), public.may_delete_account(uuid, uuid),
  public.admin_keep_reported(uuid), public.admin_reports(), public.my_blocked_members(),
  public.hidden_member_ids();
drop index if exists public.comments_checkin_id_idx;
drop table if exists public.blocks;
drop function if exists public.unfollow_on_block(), public.is_admin();
drop table if exists public.admins;

delete from public.reports where kind in ('Reported scoop', 'Reported comment');
alter table public.reports drop constraint reports_target_check, drop constraint reports_kind_check;
alter table public.reports drop column checkin_id, drop column comment_id;
alter table public.reports add constraint reports_kind_check check (kind in (
  'closed', 'renamed', 'wrong_address', 'duplicate', 'other_shop', 'bug', 'idea'
));
commit;
