-- Removes mentions in a scoop's own comment. The comments themselves stay as they are.
-- Put the app back to the version before mentions first, or the Feed can't load.
drop trigger if exists sync_check_in_mentions on public.check_ins;
drop function if exists public.sync_check_in_mentions();
drop table if exists public.check_in_mentions;
