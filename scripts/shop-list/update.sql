-- Replaces the shop list with shops.csv, all or nothing. Run with psql from the
-- folder that holds shops.csv. It only touches `shop_directory`, never `makers`.
\set ON_ERROR_STOP on
begin;

create temp table incoming (like public.shop_directory) on commit drop;
\copy incoming from 'shops.csv' with (format csv, header true)

-- A list that suddenly looks very different is more likely broken than right
do $$
declare
  had integer := (select count(*) from public.shop_directory);
  has integer := (select count(*) from incoming);
  gone integer := (
    select count(*) from public.shop_directory old
    where not exists (select 1 from incoming where incoming.id = old.id)
  );
begin
  if has < 30000 then
    raise exception 'Only % shops in the new list. Nothing was changed.', has;
  end if;
  if had > 0 and (has < had * 0.85 or has > had * 1.25) then
    raise exception 'The list would go from % to % shops. Nothing was changed.', had, has;
  end if;
  if had > 0 and gone > had * 0.25 then
    raise exception '% of % shops would be removed. Nothing was changed.', gone, had;
  end if;
end $$;

\echo Removed:
delete from public.shop_directory old
where not exists (select 1 from incoming where incoming.id = old.id);

\echo Added or changed:
insert into public.shop_directory as old
select * from incoming
on conflict (id) do update set
  name = excluded.name,
  category = excluded.category,
  street = excluded.street,
  city = excluded.city,
  state = excluded.state,
  lat = excluded.lat,
  lng = excluded.lng,
  search_text = excluded.search_text,
  chain = excluded.chain
where (old.*) is distinct from (excluded.*);

commit;
select count(*) as shops_in_list from public.shop_directory;
