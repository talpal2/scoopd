-- Removes tags in comments. The comments themselves stay as they are.
-- Put the app back to the version before tags first, or the Feed can't load.
drop trigger if exists add_comment_tags on public.comments;
drop function if exists public.add_comment_tags();
drop table if exists public.comment_tags;
