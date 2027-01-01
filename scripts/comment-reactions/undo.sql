-- Takes away Scoop! reactions on comments, and every one that was given.
-- Put the app back to the version before them first, or the Feed can't load.
-- The phone notification function can stay as it is, because nothing else uses that part of it.
drop table if exists public.comment_reactions;
