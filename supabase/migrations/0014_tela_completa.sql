begin;
-- Tela do passageiro completa: preço por km do carro, avaliação do motorista,
-- nome da rua pela nossa base e todos os lugares no mapa.
alter table public.platform_settings add column car_per_km numeric(10,2);
update public.platform_settings set moto_base=4.50, per_km=0.70, car_base=6.50, car_per_km=2.40 where id=1;
alter table public.platform_settings alter column car_per_km set default 2.40, alter column car_per_km set not null,
  add constraint settings_car_km_valid check (car_per_km >= 0);
grant update (car_per_km) on public.platform_settings to authenticated;

-- Chuva ou horário de pico: o administrador liga e o passageiro vê antes de pedir.
alter table public.platform_settings add column surge_on boolean not null default false,
  add column surge_percent numeric(5,2) not null default 20 check (surge_percent between 0 and 100);
grant update (surge_on, surge_percent) on public.platform_settings to authenticated;

-- O preço usa a distância pelas ruas. O aplicativo calcula a rota e o servidor só aceita um
-- valor possível para aqueles dois pontos; sem rota, usa a linha reta com ajuste.
drop function public.compute_fare(text,double precision,double precision,double precision,double precision);
create function public.compute_fare(p_category text,
  p_lat1 double precision, p_lng1 double precision, p_lat2 double precision, p_lng2 double precision, p_route_km numeric default null,
  out distance_km numeric, out fare numeric)
language plpgsql stable security definer set search_path=''
as $$
declare s public.platform_settings; line numeric;
begin
  if p_category is null or p_category not in ('moto','car') then
    raise exception 'Categoria inválida'; end if;
  if p_lat1 is null or p_lng1 is null or p_lat2 is null or p_lng2 is null
     or not (p_lat1 between -90 and 90 and p_lat2 between -90 and 90
             and p_lng1 between -180 and 180 and p_lng2 between -180 and 180) then
    raise exception 'Origem ou destino sem localização válida'; end if;
  select * into strict s from public.platform_settings where id=1;
  line := public.straight_km(p_lat1,p_lng1,p_lat2,p_lng2)::numeric;
  distance_km := round(case when p_route_km between line*0.95 and greatest(line*4, line+5) then p_route_km else line*s.route_factor end, 2);
  if line*s.route_factor < 0.05 then raise exception 'Origem e destino são o mesmo lugar'; end if;
  if distance_km > s.max_ride_km then
    raise exception 'Destino fora da área atendida (máximo % km)', s.max_ride_km; end if;
  fare := round((case p_category when 'moto' then s.moto_base + s.per_km*distance_km else s.car_base + s.car_per_km*distance_km end)
    * (case when s.surge_on then 1+s.surge_percent/100 else 1 end), 2);
end $$;
revoke all on function public.compute_fare(text,double precision,double precision,double precision,double precision,numeric) from public, anon, authenticated;

drop function public.quote_ride(text,double precision,double precision,double precision,double precision);
create function public.quote_ride(p_category text, p_pickup_lat double precision, p_pickup_lng double precision,
  p_dest_lat double precision, p_dest_lng double precision, p_route_km numeric default null)
returns table(distance_km numeric, fare numeric)
language plpgsql stable security definer set search_path=''
as $$
begin
  perform public.require_active_user();
  return query select f.distance_km, f.fare from public.compute_fare(p_category,p_pickup_lat,p_pickup_lng,p_dest_lat,p_dest_lng,p_route_km) f;
end $$;

-- Troco, corrida para outra pessoa, mudança de destino e hora da chegada.
alter table public.rides
  add column change_for numeric(10,2), add column rider_name text, add column rider_phone text, add column arrived_at timestamptz,
  add column new_dest_text text, add column new_dest_lat double precision, add column new_dest_lng double precision,
  add column new_dest_km numeric, add column new_dest_fare numeric;

drop function public.request_ride(text,text,text,text,double precision,double precision,double precision,double precision,numeric);
create function public.request_ride(p_origin_text text, p_destination_text text, p_category text, p_payment_method text,
  p_pickup_lat double precision, p_pickup_lng double precision, p_dest_lat double precision, p_dest_lng double precision, p_expected_fare numeric,
  p_route_km numeric default null, p_change_for numeric default null, p_rider_name text default null, p_rider_phone text default null)
returns public.rides language plpgsql security definer set search_path=''
as $$
declare me public.profiles := public.require_active_user(); f record; r public.rides; fone text := regexp_replace(coalesce(p_rider_phone,''),'\D','','g');
begin
  if me.role = 'admin' then raise exception 'Conta de administrador não pede corrida' using errcode='42501'; end if;
  if exists(select 1 from public.rides where driver_id=me.id and status in ('accepted','arrived','in_progress')) then raise exception 'Termine a corrida que você está dirigindo'; end if;
  if p_payment_method is null or p_payment_method not in ('pix','cash') then raise exception 'Forma de pagamento inválida'; end if;
  if length(trim(coalesce(p_origin_text,''))) not between 2 and 300 or length(trim(coalesce(p_destination_text,''))) not between 2 and 300 then
    raise exception 'Informe origem e destino'; end if;
  if (select count(*) from public.rides where passenger_id=me.id and created_at > now()-interval '10 minutes') >= 6 then
    raise exception 'Muitas solicitações seguidas. Aguarde alguns minutos'; end if;
  -- quem faz o motorista ir à toa várias vezes espera um pouco
  if (select count(*) from public.rides where passenger_id=me.id and status='cancelled' and accepted_at is not null and updated_at > now()-interval '2 hours'
      and (cancelled_by=me.id or cancel_reason='Passageiro não apareceu')) >= 3 then
    raise exception 'Você cancelou várias corridas com o motorista a caminho. Tente de novo mais tarde'; end if;
  if trim(coalesce(p_rider_name,'')) <> '' and (length(trim(p_rider_name)) not between 2 and 60 or length(fone) not between 10 and 13) then
    raise exception 'Informe o nome e o telefone com DDD de quem vai'; end if;
  select * into f from public.compute_fare(p_category,p_pickup_lat,p_pickup_lng,p_dest_lat,p_dest_lng,p_route_km);
  if p_expected_fare is distinct from f.fare then raise exception 'O valor da corrida mudou. Calcule novamente'; end if;
  if p_payment_method='cash' and p_change_for is not null and p_change_for not between f.fare and 500 then
    raise exception 'O troco precisa ser para um valor maior que o da corrida'; end if;
  begin
    insert into public.rides(passenger_id,origin_text,destination_text,category,payment_method,
      pickup_lat,pickup_lng,destination_lat,destination_lng,distance_km,estimated_fare,change_for,rider_name,rider_phone)
    values(me.id,trim(p_origin_text),trim(p_destination_text),p_category,p_payment_method,
      p_pickup_lat,p_pickup_lng,p_dest_lat,p_dest_lng,f.distance_km,f.fare,case when p_payment_method='cash' then p_change_for end,
      nullif(trim(coalesce(p_rider_name,'')),''),case when trim(coalesce(p_rider_name,''))<>'' then fone end) returning * into r;
  exception when unique_violation then
    raise exception 'Você já tem uma corrida em andamento';
  end;
  return r;
end $$;

create function public.ride_stamps()
returns trigger language plpgsql set search_path=''
as $$
begin
  if new.status='arrived' and old.status is distinct from new.status then new.arrived_at := now(); end if;
  -- telefone de terceiro não fica guardado depois da corrida
  if new.status in ('completed','cancelled') then new.rider_phone := null; end if;
  return new;
end $$;
create trigger ride_stamps before update on public.rides for each row execute function public.ride_stamps();

-- Mudar o destino: o passageiro pede, vê o valor novo, e só vale se o motorista aceitar.
create function public.ask_new_destination(p_ride uuid, p_text text, p_lat double precision, p_lng double precision, p_route_km numeric default null)
returns numeric language plpgsql security definer set search_path=''
as $$
declare r public.rides; f record; v numeric;
begin
  perform public.require_active_user();
  select * into r from public.rides where id=p_ride for update;
  if not found or r.passenger_id is distinct from auth.uid() then raise exception 'Corrida não encontrada' using errcode='42501'; end if;
  if r.status not in ('accepted','arrived','in_progress') then raise exception 'Agora não dá para mudar o destino'; end if;
  if length(trim(coalesce(p_text,''))) not between 2 and 300 then raise exception 'Escolha o novo destino'; end if;
  select * into f from public.compute_fare(r.category,r.pickup_lat,r.pickup_lng,p_lat,p_lng,p_route_km);
  v := greatest(f.fare,r.estimated_fare);
  update public.rides set new_dest_text=trim(p_text), new_dest_lat=p_lat, new_dest_lng=p_lng, new_dest_km=f.distance_km, new_dest_fare=v where id=p_ride;
  return v;
end $$;
create function public.answer_new_destination(p_ride uuid, p_ok boolean)
returns void language plpgsql security definer set search_path=''
as $$
declare r public.rides;
begin
  perform public.require_active_user();
  select * into r from public.rides where id=p_ride for update;
  if not found or (r.driver_id is distinct from auth.uid() and (p_ok or r.passenger_id is distinct from auth.uid())) then raise exception 'Corrida não encontrada' using errcode='42501'; end if;
  if r.new_dest_fare is null then return; end if;
  if p_ok and r.status in ('accepted','arrived','in_progress') then
    update public.rides set destination_text=r.new_dest_text, destination_lat=r.new_dest_lat, destination_lng=r.new_dest_lng, distance_km=r.new_dest_km, estimated_fare=r.new_dest_fare where id=p_ride;
  end if;
  update public.rides set new_dest_text=null, new_dest_lat=null, new_dest_lng=null, new_dest_km=null, new_dest_fare=null where id=p_ride;
end $$;

-- Passageiro não apareceu: libera o motorista depois de 5 minutos esperando.
create function public.passenger_no_show(p_ride uuid)
returns void language plpgsql security definer set search_path=''
as $$
declare r public.rides;
begin
  perform public.require_active_user();
  select * into r from public.rides where id=p_ride for update;
  if not found or r.driver_id is distinct from auth.uid() then raise exception 'Corrida não encontrada' using errcode='42501'; end if;
  if r.status <> 'arrived' then raise exception 'Só depois de chegar ao local'; end if;
  if r.arrived_at > now()-interval '5 minutes' then raise exception 'Espere 5 minutos no local antes de encerrar'; end if;
  update public.rides set status='cancelled', cancelled_by=auth.uid(), cancel_reason='Passageiro não apareceu', updated_at=now() where id=p_ride;
end $$;

-- Mensagens prontas, só durante a corrida.
create table public.ride_messages (
  id bigint generated always as identity primary key,
  ride_id uuid not null references public.rides(id) on delete cascade,
  sender_id uuid not null references public.profiles(id) on delete cascade,
  body text not null, created_at timestamptz not null default now()
);
create index ride_messages_ride on public.ride_messages(ride_id);
alter table public.ride_messages enable row level security;
revoke all on public.ride_messages from anon, authenticated;
grant select on public.ride_messages to authenticated;
grant all on public.ride_messages to service_role;
create policy "ride participants read" on public.ride_messages for select to authenticated using (exists(select 1 from public.rides r
  where r.id=ride_id and auth.uid() in (r.passenger_id,r.driver_id) and r.status in ('accepted','arrived','in_progress')));
create function public.send_quick_message(p_ride uuid, p_body text)
returns void language plpgsql security definer set search_path=''
as $$
begin
  perform public.require_active_user();
  if p_body is null or p_body <> all(array['Estou descendo','Estou na frente','Estou de camisa clara','Estou de camisa escura','Me espera 2 minutos','Estou chegando','Cheguei, estou na frente','Qual a cor da camisa?','Não estou te achando','Estou preso no trânsito']) then
    raise exception 'Mensagem inválida'; end if;
  if not exists(select 1 from public.rides r where r.id=p_ride and auth.uid() in (r.passenger_id,r.driver_id) and r.status in ('accepted','arrived','in_progress')) then
    raise exception 'Corrida não encontrada' using errcode='42501'; end if;
  if (select count(*) from public.ride_messages where ride_id=p_ride and sender_id=auth.uid()) >= 20 then raise exception 'Muitas mensagens. Ligue para a pessoa'; end if;
  insert into public.ride_messages(ride_id,sender_id,body) values(p_ride,auth.uid(),p_body);
end $$;

-- Painel: onde o aplicativo perde corrida, nos últimos 30 dias.
create function public.admin_stats()
returns jsonb language sql stable security definer set search_path=''
as $$ select case when exists(select 1 from public.profiles p where p.id=auth.uid() and p.role='admin' and not p.is_blocked) then
  (select jsonb_build_object('asked',count(*),'done',count(*) filter (where status='completed'),
    'no_driver',count(*) filter (where status='cancelled' and accepted_at is null and cancel_reason='Nenhum motorista disponível'),
    'by_passenger',count(*) filter (where status='cancelled' and cancelled_by=passenger_id and cancel_reason<>'Nenhum motorista disponível'),
    'by_driver',count(*) filter (where status='cancelled' and cancelled_by=driver_id and cancel_reason<>'Passageiro não apareceu'),
    'no_show',count(*) filter (where cancel_reason='Passageiro não apareceu'),
    'accept_seconds',round(avg(extract(epoch from accepted_at-created_at)) filter (where accepted_at is not null)),
    'pix',count(*) filter (where status='completed' and payment_method='pix'),'cash',count(*) filter (where status='completed' and payment_method='cash'))
   from public.rides where created_at > now()-interval '30 days') end $$;

alter table public.drivers add column photo_path text;

-- Cada um avalia o outro. Com 1 estrela, os dois não se encontram mais.
create table public.ride_ratings (
  ride_id uuid not null references public.rides(id) on delete cascade,
  rater_id uuid not null references public.profiles(id) on delete cascade,
  rated_id uuid not null references public.profiles(id) on delete cascade,
  stars smallint not null check (stars between 1 and 5), tags text[] not null default '{}',
  created_at timestamptz not null default now(),
  primary key (ride_id, rater_id)
);
create index ride_ratings_rated on public.ride_ratings(rated_id);
create index ride_ratings_low on public.ride_ratings(rater_id, rated_id) where stars=1;
alter table public.ride_ratings enable row level security;
revoke all on public.ride_ratings from anon, authenticated;
grant all on public.ride_ratings to service_role;

create function public.rate_ride(p_ride uuid, p_stars integer, p_tags text[] default null)
returns void language plpgsql security definer set search_path=''
as $$
declare r public.rides;
begin
  perform public.require_active_user();
  if p_stars is null or p_stars not between 1 and 5 then raise exception 'Escolha de 1 a 5 estrelas'; end if;
  if exists(select 1 from unnest(p_tags) t where t is null or t <> all(array['Bom condutor','Educado','Veículo limpo','Chegou rápido','Boa conversa','Ajudou com as malas','Capacete em bom estado','Dirigiu mal','Foi mal educado','Veículo sujo','Demorou','Caminho errado','Cobrou diferente','Pontual','Pagou certinho','Deu boas indicações','Atrasou','Problema no pagamento','Endereço errado'])) then
    raise exception 'Avaliação inválida'; end if;
  select * into r from public.rides where id=p_ride;
  if not found or auth.uid() not in (r.passenger_id,coalesce(r.driver_id,r.passenger_id)) then raise exception 'Corrida não encontrada' using errcode='42501'; end if;
  if r.status <> 'completed' then raise exception 'A corrida ainda não terminou'; end if;
  insert into public.ride_ratings(ride_id,rater_id,rated_id,stars,tags)
    values(r.id,auth.uid(),case when auth.uid()=r.passenger_id then r.driver_id else r.passenger_id end,p_stars,array(select distinct t from unnest(p_tags) t limit 6)) on conflict do nothing;
end $$;

-- A última corrida de hoje, se a pessoa ainda não avaliou.
create function public.ride_to_rate()
returns table(id uuid, name text)
language sql stable security definer set search_path=''
as $$ select l.id, p.full_name from (select r.id, r.driver_id, r.passenger_id from public.rides r where auth.uid() in (r.passenger_id,r.driver_id) and r.status='completed'
    and r.completed_at > now()-interval '1 day' order by r.completed_at desc limit 1) l
  join public.profiles p on p.id=case when l.passenger_id=auth.uid() then l.driver_id else l.passenger_id end
  where not exists(select 1 from public.ride_ratings x where x.ride_id=l.id and x.rater_id=auth.uid()) $$;

drop function public.ride_contact(uuid);
create function public.ride_contact(p_ride uuid)
returns table(name text, phone text, vehicle_model text, plate text, pickup_lat double precision,
  pickup_lng double precision, destination_lat double precision, destination_lng double precision, pix_paid boolean, rating numeric, trips integer, photo_path text, praise text[])
language sql stable security definer set search_path=''
as $$
  select case when r.driver_id=auth.uid() then coalesce(r.rider_name,p.full_name) else p.full_name end,
    case when r.driver_id=auth.uid() then coalesce(r.rider_phone,p.phone) else p.phone end, d.vehicle_model, d.plate,
    r.pickup_lat, r.pickup_lng, r.destination_lat, r.destination_lng,
    exists(select 1 from public.payment_records x where x.ride_id=r.id and x.method='pix' and x.status='approved'),
    (select round(avg(a.stars),1) from public.ride_ratings a where a.rated_id=p.id),
    (select count(*)::integer from public.rides c where p.id in (c.driver_id,c.passenger_id) and c.status='completed'),
    case when r.passenger_id=auth.uid() then d.photo_path end,
    -- os elogios que a pessoa mais recebe, só de avaliações 4 e 5
    array(select t from public.ride_ratings a, unnest(a.tags) t where a.rated_id=p.id and a.stars>=4 group by t order by count(*) desc, t limit 3)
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

-- Despacho: 1,5 km nos primeiros 15 segundos, 3 km até os 35, 5 km até o fim (60 segundos).
-- A folga de 30 segundos cobre o celular do passageiro que ficou sem internet.
-- Pagamento: direto ao motorista, no destino. Ele confirma que recebeu ao finalizar.
do $$
declare a text; b text; c text; d text; e text;
begin
  a := pg_get_functiondef('public.available_rides(double precision,double precision)'::regprocedure);
  b := pg_get_functiondef('public.accept_ride(uuid)'::regprocedure);
  c := pg_get_functiondef('public.expire_stale_rides()'::regprocedure);
  d := pg_get_functiondef('public.advance_ride(uuid,public.ride_status)'::regprocedure);
  e := pg_get_functiondef('public.ride_pix_key(uuid)'::regprocedure);
  if a not like '%where r.status=''requested'' and r.category=d.vehicle_type%' or a not like '%where x.km <= radius order by%' or a not like '%20 minutes%' or b not like '%20 minutes%' or b not like '%if r.status <> ''requested'' then%' or c not like '%20 minutes%'
    or d not like '%not paid and p_to=''in_progress'' and s.pix_direct then%' or d not like '%and s.pix_required_before_start then%'
    or e not like '%(r.status=''in_progress'' and r.paid_direct_at is not null)%' then raise exception 'função diferente da esperada'; end if;
  execute replace(replace(replace(a, 'where r.status=''requested'' and r.category=d.vehicle_type', 'where r.status=''requested'' and r.category=d.vehicle_type and r.passenger_id<>me.id and not exists(select 1 from public.ride_ratings z where z.stars=1
          and ((z.rater_id=me.id and z.rated_id=r.passenger_id) or (z.rater_id=r.passenger_id and z.rated_id=me.id)))'), '20 minutes', '90 seconds'), 'where x.km <= radius order by', 'where x.km <= least(radius, case when x.created_at > now()-interval ''15 seconds'' then 1.5
      when x.created_at > now()-interval ''35 seconds'' then 3 else 5 end) order by');
  execute replace(replace(b, '20 minutes', '90 seconds'), 'if r.status <> ''requested'' then', 'if r.passenger_id=d.user_id then raise exception ''Você não pode aceitar a própria corrida''; end if;
  if r.status <> ''requested'' then');
  execute replace(c, '20 minutes', '90 seconds');
  execute replace(replace(d, 'not paid and p_to=''in_progress'' and s.pix_direct then', 'not paid and p_to=''completed'' and s.pix_direct then'),
    'and s.pix_required_before_start then', 'and s.pix_required_before_start and not s.pix_direct then');
  execute replace(e, '(r.status=''in_progress'' and r.paid_direct_at is not null)', 'r.status=''in_progress''');
end $$;

-- Uma conta só: todo mundo é cliente. Quem envia os documentos vira também motorista, sempre pendente até a aprovação.
do $$
declare a text := pg_get_functiondef('public.submit_driver_application(text,text,text,text,text)'::regprocedure);
begin
  if a not like '%if me.role <> ''driver'' then%' or a not like '%set driver_approved=false where id=me.id%' then raise exception 'função diferente da esperada'; end if;
  execute replace(replace(a, 'if me.role <> ''driver'' then', 'if me.role = ''admin'' then'), 'set driver_approved=false where id=me.id', 'set driver_approved=false, role=''driver'' where id=me.id');
end $$;
alter policy "driver uploads own documents" on storage.objects
  with check (bucket_id='driver-documents' and (storage.foldername(name))[1]=auth.uid()::text and public.current_role()<>'admin');

-- Foto do motorista: só ele, o administrador e o passageiro da corrida em andamento veem.
create function public.set_driver_photo(p_path text)
returns void language plpgsql security definer set search_path=''
as $$
declare me public.profiles := public.require_active_user();
begin
  if split_part(coalesce(p_path,''),'/',1) <> me.id::text or p_path !~ '/foto-[0-9]+\.(jpg|png)$'
    or not exists(select 1 from storage.objects where bucket_id='driver-documents' and name=p_path) then raise exception 'Envie uma foto JPG ou PNG'; end if;
  update public.drivers set photo_path=p_path where user_id=me.id;
  if not found then raise exception 'Envie seu cadastro de motorista primeiro' using errcode='42501'; end if;
end $$;
create function public.sees_driver_photo(p_name text)
returns boolean language sql stable security definer set search_path=''
as $$ select exists(select 1 from public.drivers d join public.rides r on r.driver_id=d.user_id
  where d.photo_path=p_name and r.passenger_id=auth.uid() and r.status in ('accepted','arrived','in_progress')) $$;
create policy "passenger sees driver photo" on storage.objects for select to authenticated
  using (bucket_id='driver-documents' and public.sees_driver_photo(name));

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
    and p.proname in ('rate_ride','ride_to_rate','ride_contact','address_at','map_places','quote_ride','request_ride','ask_new_destination','answer_new_destination','passenger_no_show','send_quick_message','admin_stats','ride_stamps','set_driver_photo','sees_driver_photo','admin_add_place','admin_places','admin_remove_place')
  loop
    execute format('revoke all on function %s from public, anon', f.sig);
    execute format('grant execute on function %s to authenticated, service_role', f.sig);
  end loop;
end $$;
commit;
