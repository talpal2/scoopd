-- Removes phone notifications. Everyone would have to turn them on again afterwards.
drop trigger if exists send_push_notification on public.comments;
drop trigger if exists send_push_notification on public.check_in_tags;
drop trigger if exists send_push_notification on public.follows;
drop trigger if exists send_push_notification on public.reactions;
drop trigger if exists send_push_notification on public.comment_tags;
drop trigger if exists send_push_notification on public.check_in_mentions;
drop trigger if exists send_push_notification on public.comment_reactions;
drop function if exists public.send_push_notification();
drop function if exists public.get_push_public_key();
drop function if exists public.save_push_keys(text, text);
drop function if exists public.get_push_keys();
drop function if exists public.save_push_subscription(text, text, text);
drop table if exists public.push_recent;
drop table if exists public.push_preferences;
drop table if exists public.push_subscriptions;
delete from vault.secrets
  where name in ('push_public_key', 'push_private_key', 'push_caller_secret', 'push_function_url');
