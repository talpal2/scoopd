-- Adds the chain of each listed shop. Run once per database made before December 31, 2026,
-- before the app and the monthly update that use it. Safe: it only adds an empty column.
-- Then run "Update the shop list" to fill it.
begin;
alter table public.shop_directory add column if not exists chain text not null default '';
create index if not exists shop_directory_chain on public.shop_directory (chain) where chain <> '';
commit;

-- Undo: alter table public.shop_directory drop column chain;
