-- Tela do passageiro completa: preço por km do carro, avaliação do motorista,
-- nome da rua pela nossa base e todos os lugares no mapa.
alter table public.platform_settings add column car_per_km numeric(10,2);
update public.platform_settings set car_per_km=per_km;
alter table public.platform_settings alter column car_per_km set default 2, alter column car_per_km set not null,
  add constraint settings_car_km_valid check (car_per_km >= 0);
grant update (car_per_km) on public.platform_settings to authenticated;

create or replace function public.compute_fare(p_category text,
  p_lat1 double precision, p_lng1 double precision,
  p_lat2 double precision, p_lng2 double precision,
  out distance_km numeric, out fare numeric)
language plpgsql stable security definer set search_path=''
as $$
declare s public.platform_settings;
begin
  if p_category is null or p_category not in ('moto','car') then
    raise exception 'Categoria inválida'; end if;
  if p_lat1 is null or p_lng1 is null or p_lat2 is null or p_lng2 is null
     or not (p_lat1 between -90 and 90 and p_lat2 between -90 and 90
             and p_lng1 between -180 and 180 and p_lng2 between -180 and 180) then
    raise exception 'Origem ou destino sem localização válida'; end if;
  select * into strict s from public.platform_settings where id=1;
  distance_km := round((public.straight_km(p_lat1,p_lng1,p_lat2,p_lng2)*s.route_factor)::numeric,2);
  if distance_km < 0.05 then raise exception 'Origem e destino são o mesmo lugar'; end if;
  if distance_km > s.max_ride_km then
    raise exception 'Destino fora da área atendida (máximo % km)', s.max_ride_km; end if;
  fare := round(case p_category when 'moto' then s.moto_base + s.per_km*distance_km
                else s.car_base + s.car_per_km*distance_km end, 2);
end $$;

create table public.ride_ratings (
  ride_id uuid primary key references public.rides(id) on delete cascade,
  driver_id uuid not null references public.profiles(id) on delete cascade,
  stars smallint not null check (stars between 1 and 5),
  created_at timestamptz not null default now()
);
create index ride_ratings_driver on public.ride_ratings(driver_id);
alter table public.ride_ratings enable row level security;
revoke all on public.ride_ratings from anon, authenticated;
grant all on public.ride_ratings to service_role;

create function public.rate_ride(p_ride uuid, p_stars integer)
returns void language plpgsql security definer set search_path=''
as $$
declare r public.rides;
begin
  perform public.require_active_user();
  if p_stars is null or p_stars not between 1 and 5 then raise exception 'Escolha de 1 a 5 estrelas'; end if;
  select * into r from public.rides where id=p_ride;
  if not found or r.passenger_id is distinct from auth.uid() then raise exception 'Corrida não encontrada' using errcode='42501'; end if;
  if r.status <> 'completed' then raise exception 'A corrida ainda não terminou'; end if;
  insert into public.ride_ratings(ride_id,driver_id,stars) values(r.id,r.driver_id,p_stars) on conflict do nothing;
end $$;

-- A última corrida de hoje, se ainda não foi avaliada.
create function public.ride_to_rate()
returns table(id uuid, name text)
language sql stable security definer set search_path=''
as $$ select l.id, p.full_name from (select r.id, r.driver_id from public.rides r where r.passenger_id=auth.uid() and r.status='completed'
    and r.completed_at > now()-interval '1 day' order by r.completed_at desc limit 1) l
  join public.profiles p on p.id=l.driver_id where not exists(select 1 from public.ride_ratings x where x.ride_id=l.id) $$;

drop function public.ride_contact(uuid);
create function public.ride_contact(p_ride uuid)
returns table(name text, phone text, vehicle_model text, plate text, pickup_lat double precision,
  pickup_lng double precision, destination_lat double precision, destination_lng double precision, pix_paid boolean, rating numeric, trips integer)
language sql stable security definer set search_path=''
as $$
  select p.full_name, p.phone, d.vehicle_model, d.plate,
    r.pickup_lat, r.pickup_lng, r.destination_lat, r.destination_lng,
    exists(select 1 from public.payment_records x where x.ride_id=r.id and x.method='pix' and x.status='approved'),
    case when r.passenger_id=auth.uid() then (select round(avg(a.stars),1) from public.ride_ratings a where a.driver_id=r.driver_id) end,
    case when r.passenger_id=auth.uid() then (select count(*)::integer from public.rides c where c.driver_id=r.driver_id and c.status='completed') end
  from public.rides r
  join public.profiles p on p.id = case when r.passenger_id=auth.uid() then r.driver_id else r.passenger_id end
  left join public.drivers d on d.user_id=p.id
  where r.id=p_ride and r.status in ('accepted','arrived','in_progress')
    and (r.passenger_id=auth.uid() or r.driver_id=auth.uid())
$$;

-- Endereço de um ponto, pelo número de casa mais próximo na nossa base.
create function public.address_at(p_lat double precision, p_lng double precision)
returns text language sql stable security definer set search_path=''
as $$
  select concat_ws(', ', h.name, case when h.m <= 40 then 'perto do nº '||h.n end, nullif(h.district,''), h.city) from (
    select c.name, c.district, c.city, (e->>0)::integer n, public.straight_km(p_lat,p_lng,(e->>1)::float8,(e->>2)::float8)*1000 m
    from public.city_streets c cross join lateral jsonb_array_elements(c.houses) e
    where auth.uid() is not null and c.lat between p_lat-0.03 and p_lat+0.03 and c.lng between p_lng-0.03 and p_lng+0.03
      and (e->>1)::float8 between p_lat-0.001 and p_lat+0.001 and (e->>2)::float8 between p_lng-0.001 and p_lng+0.001
    order by m limit 1) h where h.m <= 100 $$;

-- Lugares para desenhar no pedaço do mapa que está na tela: [nome, lng, lat, qualidade].
create function public.map_places(p_south double precision, p_west double precision, p_north double precision, p_east double precision)
returns jsonb language sql stable security definer set search_path=''
as $$ select coalesce(jsonb_agg(jsonb_build_array(x.name,x.lng,x.lat,x.quality)),'[]') from (
    select p.name, p.lng, p.lat, p.quality from public.city_places p
    where auth.uid() is not null and p_north-p_south between 0 and 0.12 and p_east-p_west between 0 and 0.12
      and p.lat between p_south and p_north and p.lng between p_west and p_east and p.detail <> 'Bairro'
    order by p.quality desc limit 1500) x $$;

-- Busca: palavra genérica ("academia", "farmácia") traz a lista inteira, a mais perto primeiro.
-- Atualização mensal: não apaga os lugares que o administrador cadastrou (código "meu-").
do $$
declare a text := pg_get_functiondef('public.search_city(text,double precision,double precision,text)'::regprocedure);
  b text := pg_get_functiondef('public.import_city(jsonb,jsonb)'::regprocedure);
begin
  if a not like '%,40)*0.03 desc limit 12;%' or b not like '%where x.seen_at<t and x.lat between%' then raise exception 'função diferente da esperada'; end if;
  execute replace(a, ',40)*0.03 desc limit 12;', ',40)*(case when cardinality(words)=1 and not is_street then 0.25 else 0.03 end) desc limit 40;');
  execute replace(b, 'where x.seen_at<t and x.lat between', 'where x.seen_at<t and x.source_id not like ''meu-%'' and x.lat between');
end $$;

create function public.admin_add_place(p_name text, p_detail text, p_lat double precision, p_lng double precision, p_city text default null)
returns text language plpgsql security definer set search_path=''
as $$
declare me public.profiles := public.require_active_user(); k text := 'meu-'||gen_random_uuid();
begin
  if me.role <> 'admin' then raise exception 'Só o administrador' using errcode='42501'; end if;
  if length(trim(coalesce(p_name,''))) not between 2 and 80 then raise exception 'Escreva o nome do lugar'; end if;
  if p_lat is null or p_lng is null or p_lat not between -34 and 6 or p_lng not between -74 and -34 then raise exception 'Escolha onde fica'; end if;
  insert into public.city_places(source_id,name,detail,city,lat,lng,quality)
    values(k,trim(p_name),left(trim(coalesce(p_detail,'')),200),nullif(trim(coalesce(p_city,'')),''),p_lat,p_lng,1);
  return k;
end $$;
create function public.admin_places()
returns table(id text, name text, detail text)
language sql stable security definer set search_path=''
as $$ select c.source_id, c.name, c.detail from public.city_places c where c.source_id like 'meu-%'
  and exists(select 1 from public.profiles p where p.id=auth.uid() and p.role='admin' and not p.is_blocked) order by c.seen_at desc limit 200 $$;
create function public.admin_remove_place(p_id text)
returns void language plpgsql security definer set search_path=''
as $$
declare me public.profiles := public.require_active_user();
begin
  if me.role <> 'admin' then raise exception 'Só o administrador' using errcode='42501'; end if;
  delete from public.city_places where source_id=p_id and source_id like 'meu-%';
end $$;

do $$
declare f record;
begin
  for f in select p.oid::regprocedure sig from pg_proc p where p.pronamespace='public'::regnamespace
    and p.proname in ('rate_ride','ride_to_rate','ride_contact','address_at','map_places','admin_add_place','admin_places','admin_remove_place')
  loop
    execute format('revoke all on function %s from public, anon', f.sig);
    execute format('grant execute on function %s to authenticated, service_role', f.sig);
  end loop;
end $$;
