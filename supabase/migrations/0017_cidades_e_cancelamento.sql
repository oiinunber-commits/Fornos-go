begin;
-- ------------------------------------------------------------ preço por cidade
-- Vale o preço da cidade onde a corrida começa. Sem cidade cadastrada, vale o preço geral dos Ajustes.
create table public.city_prices (
  id bigint generated always as identity primary key,
  name text not null check (length(trim(name)) between 2 and 60),
  lat double precision not null check (lat between -90 and 90),
  lng double precision not null check (lng between -180 and 180),
  radius_km numeric(5,1) not null default 30 check (radius_km between 1 and 100),
  moto_base numeric(10,2) not null check (moto_base between 0 and 1000),
  per_km numeric(10,2) not null check (per_km between 0 and 1000),
  car_base numeric(10,2) not null check (car_base between 0 and 1000),
  car_per_km numeric(10,2) not null check (car_per_km between 0 and 1000),
  created_at timestamptz not null default now()
);
create unique index city_prices_name on public.city_prices(lower(trim(name)));
alter table public.city_prices enable row level security;
revoke all on public.city_prices from anon, authenticated;
grant select, insert, update, delete on public.city_prices to authenticated;
grant all on public.city_prices to service_role;
create policy "admin manages city prices" on public.city_prices for all to authenticated using (public.is_admin()) with check (public.is_admin());

create function public.price_at(p_lat double precision, p_lng double precision,
  out city text, out moto_base numeric, out per_km numeric, out car_base numeric, out car_per_km numeric)
language sql stable security definer set search_path=''
as $$
  select c.name, coalesce(c.moto_base,s.moto_base), coalesce(c.per_km,s.per_km), coalesce(c.car_base,s.car_base), coalesce(c.car_per_km,s.car_per_km)
  from public.platform_settings s left join lateral (
    select x.* from public.city_prices x where public.straight_km(p_lat,p_lng,x.lat,x.lng) <= x.radius_km
    order by public.straight_km(p_lat,p_lng,x.lat,x.lng) limit 1) c on true
  where s.id=1 $$;

do $$
declare a text := pg_get_functiondef('public.compute_fare(text,double precision,double precision,double precision,double precision,numeric)'::regprocedure);
begin
  if a not like '%declare s public.platform_settings; line numeric;%' or a not like '%s.moto_base + s.per_km*distance_km else s.car_base + s.car_per_km*distance_km%'
    or a not like '%select * into strict s from public.platform_settings where id=1;%' then raise exception 'função diferente da esperada'; end if;
  a := replace(a, 'declare s public.platform_settings; line numeric;', 'declare s public.platform_settings; line numeric; c record;');
  a := replace(a, 'select * into strict s from public.platform_settings where id=1;', 'select * into strict s from public.platform_settings where id=1;
  select * into strict c from public.price_at(p_lat1,p_lng1);');
  execute replace(a, 's.moto_base + s.per_km*distance_km else s.car_base + s.car_per_km*distance_km', 'c.moto_base + c.per_km*distance_km else c.car_base + c.car_per_km*distance_km');
end $$;

-- --------------------------------------------------------- taxa de cancelamento
-- 0 = desligada. Quem cancela tarde paga a taxa junto com a próxima corrida, e ela vai
-- como crédito para o motorista que foi à toa. O motorista da próxima corrida recebe do
-- passageiro e devolve pelo crédito dele. A plataforma não fica com nada.
alter table public.platform_settings add column cancel_fee numeric(10,2) not null default 0 check (cancel_fee between 0 and 10);
grant update (cancel_fee) on public.platform_settings to authenticated;
alter table public.rides
  add column cancel_fee numeric(10,2) not null default 0,  -- taxa gerada por esta corrida cancelada
  add column fee_ride_id uuid references public.rides(id), -- corrida em que ela foi cobrada
  add column debt_fee numeric(10,2) not null default 0;    -- taxas antigas dentro do valor desta corrida
create index rides_fee_open on public.rides(passenger_id) where cancel_fee > 0 and fee_ride_id is null;
create index rides_fee_ride on public.rides(fee_ride_id) where fee_ride_id is not null;
alter table public.wallet_entries drop constraint wallet_entries_kind_check;
alter table public.wallet_entries add constraint wallet_entries_kind_check
  check (kind in ('topup','topup_reversed','ride_fee','ride_credit','payout','payout_returned','adjust','cancel_fee','cancel_fee_out'));

create function public.fee_due(p_user uuid)
returns numeric language sql stable security definer set search_path=''
as $$ select coalesce(sum(r.cancel_fee),0) from public.rides r where r.passenger_id=p_user and r.cancel_fee > 0 and r.fee_ride_id is null $$;

create function public.ride_cancel_fee()
returns trigger language plpgsql security definer set search_path=''
as $$
declare s public.platform_settings; near boolean;
begin
  if new.status is not distinct from old.status then return new; end if;
  if new.status='completed' and new.debt_fee > 0 then
    select * into strict s from public.platform_settings where id=1;
    new.platform_fee := round((new.estimated_fare-new.debt_fee)*s.commission_percent/100,2);
    new.driver_net := new.estimated_fare-new.debt_fee-new.platform_fee;
  end if;
  if new.status='cancelled' and new.driver_id is not null then
    select * into strict s from public.platform_settings where id=1;
    if s.cancel_fee = 0 then return new; end if;
    if new.cancel_reason='Passageiro não apareceu' and new.cancelled_by=new.driver_id then
      -- só vale se o GPS mostra que o motorista estava mesmo no local
      select public.straight_km(d.current_lat,d.current_lng,new.pickup_lat,new.pickup_lng) <= 0.5 into near from public.drivers d where d.user_id=new.driver_id;
      if coalesce(near,false) then new.cancel_fee := s.cancel_fee; end if;
    elsif new.cancelled_by=new.passenger_id
      and coalesce(new.cancel_reason,'') not in ('Passageiro: O motorista pediu para cancelar','Passageiro: O veículo ou a placa é outro')
      and (old.status='arrived' or new.accepted_at between now()-interval '15 minutes' and now()-interval '2 minutes') then
      new.cancel_fee := s.cancel_fee;
    end if;
  end if;
  return new;
end $$;
create trigger ride_cancel_fee before update on public.rides for each row execute function public.ride_cancel_fee();

create function public.move_cancel_fee()
returns trigger language plpgsql security definer set search_path=''
as $$
begin
  if new.debt_fee = 0 or new.status is not distinct from old.status then return null; end if;
  if new.status='cancelled' then
    update public.rides set fee_ride_id=null where fee_ride_id=new.id; -- a corrida não aconteceu: a taxa continua em aberto
  elsif new.status='completed' then
    insert into public.wallet_entries(driver_id,kind,amount,ride_id)
      select r.driver_id,'cancel_fee',r.cancel_fee,r.id from public.rides r where r.fee_ride_id=new.id and r.driver_id is not null on conflict do nothing;
    -- quem recebeu do passageiro devolve; no Pix pela plataforma o valor nem passou por ele
    if new.payment_method='cash' or new.paid_direct_at is not null or exists(select 1 from public.payment_records p
        where p.ride_id=new.id and p.mp_seller is not null and p.status='approved') then
      insert into public.wallet_entries(driver_id,kind,amount,ride_id) values(new.driver_id,'cancel_fee_out',-new.debt_fee,new.id) on conflict do nothing;
    end if;
  end if;
  return null;
end $$;
create trigger rides_move_fee after update on public.rides for each row execute function public.move_cancel_fee();

-- o crédito do motorista precisa cobrir a comissão e a taxa que ele vai devolver
create function public.credit_need(p_fare numeric, p_debt numeric)
returns numeric language sql stable security definer set search_path=''
as $$ select case when p_debt=0 then p_fare else p_fare-p_debt+p_debt*100/nullif(s.commission_percent,0) end from public.platform_settings s where s.id=1 $$;

drop function public.quote_ride(text,double precision,double precision,double precision,double precision,numeric);
create function public.quote_ride(p_category text, p_pickup_lat double precision, p_pickup_lng double precision,
  p_dest_lat double precision, p_dest_lng double precision, p_route_km numeric default null)
returns table(distance_km numeric, fare numeric, debt numeric) -- fare já inclui debt
language plpgsql stable security definer set search_path=''
as $$
declare d numeric := public.fee_due(auth.uid());
begin
  perform public.require_active_user();
  return query select f.distance_km, f.fare+d, d from public.compute_fare(p_category,p_pickup_lat,p_pickup_lng,p_dest_lat,p_dest_lng,p_route_km) f;
end $$;

do $$
declare a text := pg_get_functiondef('public.request_ride(text,text,text,text,double precision,double precision,double precision,double precision,numeric,numeric,numeric,text,text)'::regprocedure);
  b text := pg_get_functiondef('public.available_rides(double precision,double precision)'::regprocedure);
  c text := pg_get_functiondef('public.accept_ride(uuid)'::regprocedure);
  d text := pg_get_functiondef('public.ask_new_destination(uuid,text,double precision,double precision,numeric)'::regprocedure);
begin
  if a not like '%  if p_expected_fare is distinct from f.fare then%' or a not like '%rider_name,rider_phone)%' or a not like '%then fone end) returning * into r;%'
    or b not like '%r.estimated_fare <= can_cash%' or c not like '%r.estimated_fare > public.cash_limit(d.user_id)%'
    or d not like '%greatest(f.fare,r.estimated_fare)%' then raise exception 'função diferente da esperada'; end if;
  a := replace(a, 'f record; r public.rides;', 'f record; due numeric; r public.rides;');
  a := replace(a, '  if p_expected_fare is distinct from f.fare then', '  due := public.fee_due(me.id); f.fare := f.fare+due;
  if p_expected_fare is distinct from f.fare then');
  a := replace(a, 'rider_name,rider_phone)', 'rider_name,rider_phone,debt_fee)');
  a := replace(a, 'then fone end) returning * into r;', 'then fone end,due) returning * into r;
    if due > 0 then update public.rides set fee_ride_id=r.id where passenger_id=me.id and cancel_fee > 0 and fee_ride_id is null; end if;');
  execute a;
  execute replace(b, 'r.estimated_fare <= can_cash', 'public.credit_need(r.estimated_fare,r.debt_fee) <= can_cash');
  execute replace(c, 'r.estimated_fare > public.cash_limit(d.user_id)', 'public.credit_need(r.estimated_fare,r.debt_fee) > public.cash_limit(d.user_id)');
  execute replace(d, 'greatest(f.fare,r.estimated_fare)', 'greatest(f.fare+r.debt_fee,r.estimated_fare)');
end $$;

revoke all on function public.price_at(double precision,double precision), public.fee_due(uuid), public.credit_need(numeric,numeric),
  public.ride_cancel_fee(), public.move_cancel_fee(), public.quote_ride(text,double precision,double precision,double precision,double precision,numeric) from public, anon, authenticated;
grant execute on function public.price_at(double precision,double precision), public.quote_ride(text,double precision,double precision,double precision,double precision,numeric) to authenticated, service_role;
commit;
