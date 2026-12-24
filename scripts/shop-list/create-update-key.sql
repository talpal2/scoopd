-- Makes the key the monthly update uses. Run setup.sql first, then run this in the
-- Supabase SQL editor. It shows a password once: save it as the GitHub secret
-- SHOP_LIST_PASSWORD_LIVE (or SHOP_LIST_PASSWORD_PRACTICE), nowhere else.
-- The key can only change the downloaded shop list. Running this again makes a new
-- password and cancels the old one.
do $$
declare
  secret text := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
begin
  if not exists (select 1 from pg_roles where rolname = 'shop_list_updater') then
    create role shop_list_updater login noinherit connection limit 3;
  end if;
  execute format('alter role shop_list_updater password %L', secret);
  perform set_config('shop_list.secret', secret, false);
end $$;

grant usage on schema public to shop_list_updater;
grant select, insert, update, delete on public.shop_directory to shop_list_updater;
drop policy if exists "The monthly update can change the shop list" on public.shop_directory;
create policy "The monthly update can change the shop list" on public.shop_directory
  for all to shop_list_updater using (true) with check (true);

select current_setting('shop_list.secret') as password;
