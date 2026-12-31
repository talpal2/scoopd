-- The downloaded list of US ice cream shops. Run once per database, as its owner.
-- It is separate from `makers`: a shop joins `makers` only when someone logs a
-- scoop there, so replacing this list never touches anyone's scoops.
begin;

create table public.shop_directory (
  id text primary key,
  name text not null,
  category text not null default '',
  street text not null,
  city text not null,
  state text not null,
  lat double precision not null,
  lng double precision not null,
  search_text text not null,
  -- A chain's id in src/constants/shopChains.js, "website|name" (find-chains.js), or empty. Keep it last, as in shops.csv.
  chain text not null default ''
);

create index shop_directory_lat_lng on public.shop_directory (lat, lng);
create index shop_directory_search on public.shop_directory using gin (search_text gin_trgm_ops);
create index shop_directory_chain on public.shop_directory (chain) where chain <> '';

-- Members can read the list. Nobody can change it from the app.
alter table public.shop_directory enable row level security;
revoke all on public.shop_directory from anon, authenticated;
grant select on public.shop_directory to authenticated;
create policy "Members can read the shop list" on public.shop_directory
  for select to authenticated using (true);

-- Shops with every typed word at the start of a word, closest first when
-- `near_lat` and `near_lng` are given. Also returns likely misspellings within
-- about 30 miles, or anywhere if nothing matches, with `is_exact` false.
create function public.search_shop_directory(
  query text,
  near_lat double precision default null,
  near_lng double precision default null,
  max_results integer default 10
)
returns table (
  id text, name text, category text, street text, city text, state text,
  lat double precision, lng double precision, is_exact boolean
)
language sql stable security invoker
set search_path = public
set pg_trgm.word_similarity_threshold = 0.45
as $$
  with typed as (
    select
      trim(regexp_replace(lower(left(query, 80)), '[^a-z0-9]+', ' ', 'g')) as text,
      least(greatest(max_results, 1), 20) as amount
  ),
  patterns as (
    select array(
      select '% ' || word || '%' from regexp_split_to_table(typed.text, ' ') as word
    ) as list
    from typed
  ),
  exact as materialized (
    select s.*,
      (s.lat - near_lat) ^ 2 + ((s.lng - near_lng) * cos(radians(near_lat))) ^ 2 as gap
    from public.shop_directory s, typed
    where length(typed.text) >= 3
      and s.search_text like all ((select list from patterns)::text[])
    order by gap nulls last, length(s.search_text), s.id
    limit (select amount from typed)
  ),
  alike as materialized (
    select s.*,
      (s.lat - near_lat) ^ 2 + ((s.lng - near_lng) * cos(radians(near_lat))) ^ 2 as gap,
      word_similarity(typed.text, s.search_text) as score,
      coalesce(
        s.lat between near_lat - 0.45 and near_lat + 0.45
          and s.lng between near_lng - 0.6 and near_lng + 0.6,
        false
      ) as is_close
    from public.shop_directory s, typed
    where length(typed.text) >= 4
      and typed.text <% s.search_text
      -- The first word has to be like the name, so "mcdonalds" isn't every
      -- shop in McDonald, PA
      and word_similarity(split_part(typed.text, ' ', 1), replace(s.name, '''', '')) >= 0.4
      and s.id not in (select exact.id from exact)
      and (
        not exists (select 1 from exact)
        or (s.lat between near_lat - 0.45 and near_lat + 0.45
          and s.lng between near_lng - 0.6 and near_lng + 0.6)
      )
    order by is_close desc, score desc, gap nulls last, s.id
    limit 5
  )
  select e.id, e.name, e.category, e.street, e.city, e.state, e.lat, e.lng, true from exact e
  union all
  select a.id, a.name, a.category, a.street, a.city, a.state, a.lat, a.lng, false from alike a
$$;

revoke all on function public.search_shop_directory from public, anon;
grant execute on function public.search_shop_directory to authenticated;

commit;
