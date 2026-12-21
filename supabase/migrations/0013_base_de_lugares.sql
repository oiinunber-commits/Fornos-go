-- Lugares, ruas e números vêm de bases abertas (Overture Maps e Censo do IBGE),
-- carregadas por cidade. Ninguém precisa mais marcar lugar no mapa.
create extension if not exists pg_trgm with schema extensions;
drop function public.suggest_place(text,text,double precision,double precision);
drop function public.admin_review_place(uuid,boolean);
drop function public.search_local_places(text,double precision,double precision);
drop table public.local_places;

-- Como a palavra soa: "xuxi", "suxi" e "sushi" ficam iguais; "Paulo IV" acha "Paulo VI".
create function public.sound_text(p text)
returns text language sql immutable set search_path=''
as $$ select regexp_replace(replace(translate(
  regexp_replace(regexp_replace(replace(replace(replace(replace(
    regexp_replace(public.plain_text(p),'\m(iv|quarto|sexto)\M','vi','g'),'ph','f'),'sh','s'),'ch','s'),'qu','c'),'c([ei])','s\1','g'),'g([ei])','j\1','g'),
  'xzqkwy','ssccvi'),'h',''),'([a-z])\1+','\1','g') $$;

create table public.city_places (
  source_id text primary key, name text not null, detail text not null default '', city text,
  lat double precision not null, lng double precision not null, quality real not null default 1, seen_at timestamptz not null default now(),
  sound text generated always as (public.sound_text(name)) stored,
  sound_all text generated always as (public.sound_text(name||' '||detail)) stored
);
create index city_places_geo on public.city_places(lat, lng);
create table public.city_streets (
  source_id text primary key, name text not null, district text not null default '', city text not null,
  lat double precision not null, lng double precision not null, houses jsonb not null default '[]', seen_at timestamptz not null default now(),
  sound text generated always as (public.sound_text(name)) stored,
  sound_all text generated always as (public.sound_text(name||' '||district)) stored
);
create index city_streets_geo on public.city_streets(lat, lng);
alter table public.city_places enable row level security;
alter table public.city_streets enable row level security;
revoke all on public.city_places, public.city_streets from anon, authenticated;
grant all on public.city_places, public.city_streets to service_role;

create function public.search_city(p_q text, p_lat double precision, p_lng double precision, p_city text default null)
returns table(name text, detail text, city text, lat double precision, lng double precision)
language plpgsql stable security definer set search_path=''
as $$
declare raw text := public.plain_text(left(p_q,120)); num integer; body text; words text[]; wbody text[]; full_q text; body_q text; is_street boolean; here text := public.plain_text(p_city);
  skip text[] := array['e','de','da','do','das','dos','a','o','em','no','na','ate','cia','rua','r','avenida','av','travessa','tv','trav','alameda','rodovia','rod','numero','n','no','casa','bairro','perto'];
begin
  if auth.uid() is null or length(raw) < 2 or p_lat is null or p_lng is null then return; end if;
  -- "rua paulo vi 120": separa o último número do nome da rua
  num := (regexp_match(raw,'(?:^|\s)(\d{1,5})$'))[1]::integer;
  body := case when num is null then raw else trim(regexp_replace(raw,'\d{1,5}$','')) end;
  is_street := raw ~ '^(rua|r|avenida|av|travessa|tv|trav|alameda|rodovia|rod)\s' or num is not null;
  full_q := public.sound_text(raw); body_q := public.sound_text(body);
  select coalesce(array_agg(regexp_replace(public.sound_text(x),'(?<=[a-z]{5})[ao]s?$','')),'{}') into words from unnest(string_to_array(raw,' ')) x where x<>all(skip);
  select coalesce(array_agg(regexp_replace(public.sound_text(x),'(?<=[a-z]{5})[ao]s?$','')),'{}') into wbody from unnest(string_to_array(body,' ')) x where x<>all(skip);
  return query
  with p as (
    select c.name n, c.detail d, c.city m, c.lat la, c.lng lo, false st, cardinality(words) nw,
      (select count(*) from unnest(words) w where position(case when length(w)<=3 then ' '||w else w end in ' '||c.sound_all)>0) h, (select count(*) from unnest(words) w where position(case when length(w)<=3 then ' '||w else w end in ' '||c.sound)>0) hn,
      extensions.word_similarity(full_q,c.sound) ws, extensions.similarity(full_q,c.sound) si, c.quality q
    from public.city_places c
    where c.lat between p_lat-0.4 and p_lat+0.4 and c.lng between p_lng-0.4 and p_lng+0.4 and (here='' or c.city is null or public.plain_text(c.city)=here)
  ), s0 as (
    select c.*, v.use_num, cardinality(v.w) nw, (select count(*) from unnest(v.w) w where position(' '||w in ' '||c.sound_all)>0) h,
      (select count(*) from unnest(v.w) w where position(' '||w in ' '||c.sound)>0) hn, extensions.word_similarity(v.t,c.sound) ws, extensions.similarity(v.t,c.sound) si
    from public.city_streets c cross join lateral (
      select words w, full_q t, false use_num union all select wbody, body_q, true where num is not null and cardinality(wbody)>0) v
    where c.lat between p_lat-0.4 and p_lat+0.4 and c.lng between p_lng-0.4 and p_lng+0.4 and (here='' or public.plain_text(c.city)=here)
  ), s1 as (
    select distinct on (x.source_id) x.* from s0 x where x.hn>0 or x.ws>=0.55
    order by x.source_id, (x.h=x.nw) desc, x.use_num desc, x.ws desc
  ), s2 as (
    select * from s1 y order by (y.h=y.nw) desc, y.h desc, y.ws+y.si desc, public.straight_km(p_lat,p_lng,y.lat,y.lng) limit 15
  ), s as (
    select case when s2.use_num then s2.name||' nº '||num else s2.name end n,
      concat_ws(' · ',nullif(s2.district,''),case when s2.use_num and k.nn is distinct from num then coalesce('perto do nº '||k.nn,'número não cadastrado, confira no mapa') end) d,
      s2.city m, coalesce(k.la,s2.lat) la, coalesce(k.lo,s2.lng) lo, true st, s2.nw, s2.h, s2.hn, s2.ws, s2.si,
      (case when s2.use_num and k.nn=num then 1 when s2.use_num and k.nn is not null then 1-least(abs(k.nn-num)/300.0,0.6) else 0.8 end)::real q
    from s2 left join lateral (select (e->>0)::int nn, (e->>1)::float8 la, (e->>2)::float8 lo from jsonb_array_elements(s2.houses) e
      where s2.use_num order by abs((e->>0)::int-num) limit 1) k on true
  ), a as (select * from p where p.hn>0 or p.ws>=case when length(full_q)>=6 then 0.5 else 0.6 end union all select * from s)
  -- havendo resultado com todas as palavras, os parciais só atrapalham
  select a.n, a.d, a.m, a.la, a.lo from a
  where (a.nw>0 and a.h=a.nw) or not exists(select 1 from a f where f.nw>0 and f.h=f.nw)
  order by (a.nw>0 and a.h=a.nw) desc, (is_street and a.st) desc,
    a.h::real/greatest(a.nw,1) + a.ws + a.si + a.q*0.4 - least(public.straight_km(p_lat,p_lng,a.la,a.lo),40)*0.03 desc limit 12;
end $$;

-- Recebe os arquivos do ramo "dados". O que sumiu da base nova é apagado da área.
create function public.import_city(p_places jsonb, p_streets jsonb)
returns text language plpgsql security definer set search_path=''
as $$
declare a integer; b integer; t timestamptz := clock_timestamp();
begin
  if jsonb_array_length(p_places) < 100 or jsonb_array_length(p_streets) < 20 then raise exception 'Arquivo incompleto'; end if;
  insert into public.city_places(source_id,name,detail,city,lat,lng,quality,seen_at)
  select distinct on (r->>'i') r->>'i', left(r->>'n',80), left(coalesce(r->>'a',''),200), nullif(r->>'m',''), (r->>'lat')::float8, (r->>'lng')::float8, coalesce((r->>'q')::real,0.5), t
  from jsonb_array_elements(p_places) r where r->>'i' is not null and length(r->>'n')>=2
  on conflict (source_id) do update set name=excluded.name, detail=excluded.detail, city=excluded.city, lat=excluded.lat, lng=excluded.lng, quality=excluded.quality, seen_at=t;
  get diagnostics a = row_count;
  insert into public.city_streets(source_id,name,district,city,lat,lng,houses,seen_at)
  select distinct on (r->>'i') r->>'i', r->>'n', coalesce(r->>'b',''), r->>'m', (r->>'lat')::float8, (r->>'lng')::float8, coalesce(r->'c','[]'), t
  from jsonb_array_elements(p_streets) r where r->>'i' is not null
  on conflict (source_id) do update set name=excluded.name, district=excluded.district, city=excluded.city, lat=excluded.lat, lng=excluded.lng, houses=excluded.houses, seen_at=t;
  get diagnostics b = row_count;
  delete from public.city_places x using (select min(y.lat) a1, max(y.lat) a2, min(y.lng) o1, max(y.lng) o2 from public.city_places y where y.seen_at=t) z
    where x.seen_at<t and x.lat between z.a1 and z.a2 and x.lng between z.o1 and z.o2;
  delete from public.city_streets x where x.seen_at<t and x.city in (select y.city from public.city_streets y where y.seen_at=t);
  return a||' lugares, '||b||' ruas';
end $$;

do $$
declare f record;
begin
  for f in select p.oid::regprocedure sig, p.proname from pg_proc p where p.pronamespace='public'::regnamespace and p.proname in ('sound_text','search_city','import_city')
  loop
    execute format('revoke all on function %s from public, anon, authenticated', f.sig);
    execute format('grant execute on function %s to service_role', f.sig);
    if f.proname='search_city' then execute format('grant execute on function %s to authenticated', f.sig); end if;
  end loop;
end $$;
