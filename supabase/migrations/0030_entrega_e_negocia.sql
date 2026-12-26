begin;
-- Entrega melhorada e preço negociável, do jeito da AEL.
--
-- Entrega: o pacote tem tamanho (pequeno, médio ou grande), com acréscimo
-- configurável no painel. Cada entrega ganha um código de 4 números: quem
-- recebe fala o código ao motorista, e a entrega só finaliza com o código
-- certo (até 5 tentativas). O motorista pode tirar foto do pacote na coleta
-- e na entrega, e quem enviou vê a foto no app.
--
-- Negocia: o passageiro pode oferecer um preço um pouco menor ou maior que o
-- normal, dentro da faixa configurada no painel (padrão: de 70% a 150% do
-- preço normal). A taxa de R$ 0,70 continua dentro do preço oferecido, o
-- passageiro não vê taxa separada e o motorista vê quanto ele recebe antes
-- de aceitar. Crédito e Pix funcionam igual, porque o valor final da corrida
-- continua sendo um preço fechado como sempre foi.

alter table public.platform_settings
  add column delivery_medium_fee numeric(10,2) not null default 2.00 check (delivery_medium_fee between 0 and 50),
  add column delivery_large_fee numeric(10,2) not null default 4.00 check (delivery_large_fee between 0 and 50),
  add column negotiate_on boolean not null default true,
  add column negotiate_min_percent integer not null default 70 check (negotiate_min_percent between 50 and 100),
  add column negotiate_max_percent integer not null default 150 check (negotiate_max_percent between 100 and 300);
grant update (delivery_medium_fee, delivery_large_fee, negotiate_on, negotiate_min_percent, negotiate_max_percent)
  on public.platform_settings to authenticated;

-- Preço normal da corrida, para o motorista comparar com a oferta negociada.
alter table public.rides
  add column normal_fare numeric(10,2);
comment on column public.rides.normal_fare is 'Preço normal sem negociação; estimated_fare é o preço final combinado';

alter table public.ride_deliveries
  add column size text not null default 'small' check (size in ('small','medium','large')),
  add column confirm_code text,
  add column code_attempts integer not null default 0,
  add column code_confirmed boolean not null default false,
  add column pickup_photo_path text,
  add column delivery_photo_path text;

-- Pedir corrida: agora aceita preço oferecido (negocia) e acréscimo do
-- tamanho do pacote, sempre validando a faixa no servidor.
do $$
declare a text := pg_get_functiondef('public.request_ride(text,text,text,text,double precision,double precision,double precision,double precision,numeric,numeric,numeric,text,text)'::regprocedure);
begin
  if a not like '%p_rider_phone text DEFAULT NULL::text)%'
    or a not like '%declare me public.profiles := public.require_active_user(); f record; due numeric; fee numeric; r public.rides;%'
    or a not like '%due := public.fee_due(me.id); select s.app_fee into strict fee from public.platform_settings s where s.id=1; f.fare := f.fare+fee+due;%'
    or a not like '%if p_expected_fare is distinct from f.fare then raise exception ''O valor da corrida mudou. Calcule novamente''; end if;%'
    or a not like '%rider_name,rider_phone,debt_fee,app_fee)%'
    or a not like '%then fone end,due,fee) returning * into r;%'
  then raise exception 'função diferente da esperada'; end if;
  a := replace(a, 'p_rider_phone text DEFAULT NULL::text)',
    'p_rider_phone text DEFAULT NULL::text, p_offer_fare numeric DEFAULT NULL::numeric, p_extra_fee numeric DEFAULT 0)');
  a := replace(a, 'declare me public.profiles := public.require_active_user(); f record; due numeric; fee numeric; r public.rides;',
    'declare me public.profiles := public.require_active_user(); f record; due numeric; fee numeric; r public.rides; st public.platform_settings; normal numeric;');
  a := replace(a, 'due := public.fee_due(me.id); select s.app_fee into strict fee from public.platform_settings s where s.id=1; f.fare := f.fare+fee+due;',
    'due := public.fee_due(me.id); select * into strict st from public.platform_settings s where s.id=1; fee := st.app_fee;
  if coalesce(p_extra_fee,0) not between 0 and 50 then raise exception ''Acréscimo inválido''; end if;
  f.fare := f.fare+fee+due+coalesce(p_extra_fee,0); normal := f.fare;');
  a := replace(a, 'if p_expected_fare is distinct from f.fare then raise exception ''O valor da corrida mudou. Calcule novamente''; end if;',
    'if p_expected_fare is distinct from f.fare then raise exception ''O valor da corrida mudou. Calcule novamente''; end if;
  if p_offer_fare is not null then
    if not st.negotiate_on then raise exception ''A negociação de preço está desligada agora''; end if;
    if p_offer_fare < ceil(normal*st.negotiate_min_percent/100) or p_offer_fare > floor(normal*st.negotiate_max_percent/100)
       or p_offer_fare-fee-due < 3 then
      raise exception ''Ofereça entre % e % nesta corrida'', ceil(normal*st.negotiate_min_percent/100), floor(normal*st.negotiate_max_percent/100);
    end if;
    f.fare := round(p_offer_fare,2);
  end if;');
  a := replace(a, 'rider_name,rider_phone,debt_fee,app_fee)', 'rider_name,rider_phone,debt_fee,app_fee,normal_fare)');
  a := replace(a, 'then fone end,due,fee) returning * into r;', 'then fone end,due,fee,normal) returning * into r;');
  drop function public.request_ride(text,text,text,text,double precision,double precision,double precision,double precision,numeric,numeric,numeric,text,text);
  execute a;
end $$;
revoke all on function public.request_ride(text,text,text,text,double precision,double precision,double precision,double precision,numeric,numeric,numeric,text,text,numeric,numeric) from public, anon;
grant execute on function public.request_ride(text,text,text,text,double precision,double precision,double precision,double precision,numeric,numeric,numeric,text,text,numeric,numeric) to authenticated;

-- Entrega com tamanho, código de confirmação e preço negociável opcional.
drop function public.request_delivery(text,text,text,double precision,double precision,double precision,double precision,numeric,text,text,text,text,numeric,numeric);
create function public.request_delivery(p_origin_text text, p_destination_text text, p_payment_method text,
  p_pickup_lat double precision, p_pickup_lng double precision, p_dest_lat double precision, p_dest_lng double precision, p_expected_fare numeric,
  p_item text, p_receiver_name text, p_receiver_phone text, p_payer text, p_route_km numeric default null, p_change_for numeric default null,
  p_size text default 'small', p_offer_fare numeric default null)
returns public.rides language plpgsql security definer set search_path=''
as $$
declare r public.rides; fone text := regexp_replace(coalesce(p_receiver_phone,''),'\D','','g'); extra numeric; st public.platform_settings;
begin
  perform public.require_active_user();
  if length(trim(coalesce(p_item,''))) not between 2 and 80 then raise exception 'Diga o que vai ser entregue'; end if;
  if length(trim(coalesce(p_receiver_name,''))) not between 2 and 60 or length(fone) not between 10 and 13 then
    raise exception 'Informe o nome e o telefone com DDD de quem vai receber'; end if;
  if p_payer is null or p_payer not in ('sender','receiver') then raise exception 'Escolha quem paga a entrega'; end if;
  if coalesce(p_size,'small') not in ('small','medium','large') then raise exception 'Escolha o tamanho do pacote'; end if;
  select * into strict st from public.platform_settings s where s.id=1;
  extra := case coalesce(p_size,'small') when 'medium' then st.delivery_medium_fee when 'large' then st.delivery_large_fee else 0 end;
  r := public.request_ride(p_origin_text,p_destination_text,'moto',p_payment_method,p_pickup_lat,p_pickup_lng,p_dest_lat,p_dest_lng,p_expected_fare,p_route_km,p_change_for,null,null,p_offer_fare,extra);
  insert into public.ride_deliveries(ride_id,item,receiver_name,receiver_phone,payer,size,confirm_code)
  values(r.id,trim(p_item),trim(p_receiver_name),fone,p_payer,coalesce(p_size,'small'),
    lpad((floor(random()*10000))::integer::text,4,'0'));
  return r;
end $$;
revoke all on function public.request_delivery(text,text,text,double precision,double precision,double precision,double precision,numeric,text,text,text,text,numeric,numeric,text,numeric) from public, anon;
grant execute on function public.request_delivery(text,text,text,double precision,double precision,double precision,double precision,numeric,text,text,text,text,numeric,numeric,text,numeric) to authenticated;

-- Confirmar a entrega com o código de quem recebe (até 5 tentativas).
create or replace function public.confirm_delivery(p_ride uuid, p_code text)
returns boolean language plpgsql security definer set search_path=''
as $$
declare entrega public.ride_deliveries;
begin
  perform public.require_active_user();
  select x.* into entrega from public.ride_deliveries x join public.rides r on r.id=x.ride_id
    where x.ride_id=p_ride and r.driver_id=auth.uid() and r.status='in_progress' for update of x;
  if not found then raise exception 'Entrega não encontrada' using errcode='42501'; end if;
  if entrega.code_confirmed then return true; end if;
  if entrega.confirm_code is null then
    update public.ride_deliveries set code_confirmed=true where ride_id=p_ride; return true;
  end if;
  if entrega.code_attempts >= 5 then
    raise exception 'Muitas tentativas de código. Fale com o suporte da AEL no WhatsApp';
  end if;
  if trim(coalesce(p_code,'')) <> entrega.confirm_code then
    update public.ride_deliveries set code_attempts=code_attempts+1 where ride_id=p_ride;
    raise exception 'Código errado. Confira com quem vai receber e tente de novo';
  end if;
  update public.ride_deliveries set code_confirmed=true where ride_id=p_ride;
  return true;
end $$;
revoke all on function public.confirm_delivery(uuid,text) from public, anon;
grant execute on function public.confirm_delivery(uuid,text) to authenticated;

-- Foto do pacote na coleta ou na entrega, no mesmo envio de foto do app.
create or replace function public.set_delivery_photo(p_ride uuid, p_kind text, p_path text)
returns boolean language plpgsql security definer set search_path=''
as $$
begin
  perform public.require_active_user();
  if p_kind not in ('pickup','delivery') then raise exception 'Foto inválida'; end if;
  if not exists(select 1 from public.rides r join public.ride_deliveries e on e.ride_id=r.id
      where r.id=p_ride and r.driver_id=auth.uid() and r.status in ('accepted','arrived','in_progress'))
     or split_part(coalesce(p_path,''),'/',1) <> auth.uid()::text
     or not exists(select 1 from storage.objects where bucket_id='driver-documents' and name=p_path)
  then raise exception 'Não foi possível guardar a foto' using errcode='42501'; end if;
  update public.ride_deliveries
    set pickup_photo_path=case when p_kind='pickup' then p_path else pickup_photo_path end,
        delivery_photo_path=case when p_kind='delivery' then p_path else delivery_photo_path end
    where ride_id=p_ride;
  return true;
end $$;
revoke all on function public.set_delivery_photo(uuid,text,text) from public, anon;
grant execute on function public.set_delivery_photo(uuid,text,text) to authenticated;

-- Quem enviou consegue ver a foto do pacote que o motorista tirou.
create policy "sender sees delivery photo" on storage.objects for select to authenticated
  using (bucket_id='driver-documents' and exists(
    select 1 from public.ride_deliveries e join public.rides r on r.id=e.ride_id
    where r.passenger_id=(select auth.uid())
      and name in (e.pickup_photo_path, e.delivery_photo_path)));

-- A entrega só finaliza com o código confirmado.
do $$
declare a text := pg_get_functiondef('public.advance_ride(uuid,public.ride_status)'::regprocedure);
begin
  if a not like '%select * into strict s from public.platform_settings where id=1;%'
  then raise exception 'função diferente da esperada'; end if;
  execute replace(a, 'select * into strict s from public.platform_settings where id=1;',
    'select * into strict s from public.platform_settings where id=1;
  if p_to=''completed'' and exists(select 1 from public.ride_deliveries e
      where e.ride_id=r.id and e.confirm_code is not null and not e.code_confirmed) then
    raise exception ''Peça o código de 4 números a quem recebeu e confirme a entrega antes de finalizar'';
  end if;');
end $$;

-- Lista do motorista: mostra o preço normal ao lado da oferta negociada e o
-- tamanho do pacote, para ele decidir sabendo quanto recebe.
drop function public.available_rides(double precision,double precision);
create function public.available_rides(p_lat double precision default null, p_lng double precision default null)
returns table(id uuid, origin_text text, destination_text text, category text, payment_method text,
  distance_km numeric, estimated_fare numeric, app_fee numeric, debt_fee numeric, km_to_pickup numeric,
  created_at timestamptz, scheduled_for timestamptz, normal_fare numeric, delivery_size text)
language plpgsql stable security definer set search_path=''
as $$
declare me public.profiles := public.require_active_user(); d public.drivers; radius numeric; can_cash numeric := public.cash_limit(auth.uid()); direct boolean;
begin
  select * into d from public.drivers where user_id=me.id;
  if not found or not d.approved or not d.is_online then return; end if;
  if exists(select 1 from public.rides a where a.driver_id=me.id and a.status in ('accepted','arrived','in_progress')) then return; end if;
  if p_lat is null or p_lng is null then p_lat := d.current_lat; p_lng := d.current_lng; end if;
  if p_lat is null or p_lng is null then return; end if;
  select s.driver_radius_km, s.pix_direct into strict radius, direct from public.platform_settings s where s.id=1;
  return query
    select x.* from (
      select r.id,r.origin_text,r.destination_text,
        case when e.ride_id is not null then 'delivery' else r.category end,
        r.payment_method,r.distance_km,r.estimated_fare,r.app_fee,r.debt_fee,
        round(public.straight_km(p_lat,p_lng,r.pickup_lat,r.pickup_lng)::numeric,1) as km, r.created_at, r.scheduled_for,
        r.normal_fare, e.size
      from public.rides r
      left join public.ride_deliveries e on e.ride_id=r.id
      where r.status='requested' and r.category=d.vehicle_type and r.passenger_id<>me.id and not exists(select 1 from public.ride_ratings z where z.stars=1
          and ((z.rater_id=me.id and z.rated_id=r.passenger_id) or (z.rater_id=r.passenger_id and z.rated_id=me.id)))
        and ((r.scheduled_for is null and r.created_at > now()-interval '90 seconds')
          or (r.scheduled_for is not null and r.scheduled_for <= now()+interval '20 minutes'
              and r.scheduled_for > now()-interval '15 minutes'))
        and (r.payment_method='cash' or not direct or d.pix_key is not null)
        and ((r.payment_method='pix' and not direct) or can_cash is null or (r.app_fee+r.debt_fee) <= can_cash)) x
    where x.km <= least(radius, case when x.scheduled_for is not null then 5
      when x.created_at > now()-interval '15 seconds' then 1.5
      when x.created_at > now()-interval '35 seconds' then 3 else 5 end) order by x.km, x.created_at limit 20;
end $$;
revoke all on function public.available_rides(double precision,double precision) from public, anon;
grant execute on function public.available_rides(double precision,double precision) to authenticated, service_role;


-- O código de confirmação não fica visível na tabela: só quem enviou recebe,
-- por esta função. Assim o motorista não consegue ler o código antes da hora.
revoke select on public.ride_deliveries from authenticated;
grant select (ride_id, item, receiver_name, receiver_phone, payer, size, code_confirmed, pickup_photo_path, delivery_photo_path)
  on public.ride_deliveries to authenticated;
create or replace function public.delivery_code(p_ride uuid)
returns text language sql stable security definer set search_path=''
as $$ select e.confirm_code from public.ride_deliveries e join public.rides r on r.id=e.ride_id
  where e.ride_id=p_ride and r.passenger_id=auth.uid() $$;
revoke all on function public.delivery_code(uuid) from public, anon;
grant execute on function public.delivery_code(uuid) to authenticated;


-- Agendar também aceita preço negociado, com a mesma validação da corrida normal.
drop function public.schedule_ride(text,text,text,text,double precision,double precision,double precision,double precision,numeric,timestamptz,numeric,numeric,text,text);
create function public.schedule_ride(p_origin_text text, p_destination_text text,
  p_category text, p_payment_method text,
  p_pickup_lat double precision, p_pickup_lng double precision,
  p_dest_lat double precision, p_dest_lng double precision, p_expected_fare numeric,
  p_scheduled_for timestamptz,
  p_route_km numeric default null, p_change_for numeric default null,
  p_rider_name text default null, p_rider_phone text default null,
  p_offer_fare numeric default null)
returns public.rides language plpgsql security definer set search_path=''
as $$
declare r public.rides;
begin
  if p_scheduled_for is null or p_scheduled_for < now() + interval '25 minutes' then
    raise exception 'Escolha um horário pelo menos 25 minutos à frente. Para agora, peça a corrida normal';
  end if;
  if p_scheduled_for > now() + interval '7 days' then
    raise exception 'Só dá para agendar até 7 dias à frente';
  end if;
  if (select count(*) from public.rides where passenger_id = auth.uid()
      and status = 'requested' and scheduled_for > now()) >= 3 then
    raise exception 'Você já tem 3 corridas agendadas. Cancele uma para agendar outra';
  end if;
  r := public.request_ride(p_origin_text, p_destination_text, p_category, p_payment_method,
    p_pickup_lat, p_pickup_lng, p_dest_lat, p_dest_lng, p_expected_fare,
    p_route_km, p_change_for, p_rider_name, p_rider_phone, p_offer_fare, 0);
  update public.rides set scheduled_for = p_scheduled_for, updated_at = now()
    where id = r.id returning * into r;
  return r;
end $$;
revoke all on function public.schedule_ride(text,text,text,text,double precision,double precision,double precision,double precision,numeric,timestamptz,numeric,numeric,text,text,numeric) from public, anon;
grant execute on function public.schedule_ride(text,text,text,text,double precision,double precision,double precision,double precision,numeric,timestamptz,numeric,numeric,text,text,numeric) to authenticated;

commit;
