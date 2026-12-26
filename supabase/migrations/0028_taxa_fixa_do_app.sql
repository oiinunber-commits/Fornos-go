begin;
-- Taxa fixa do app: R$ 0,70 por corrida, cobrada do passageiro dentro do preço.
-- O passageiro vê só o preço total (a taxa não aparece separada para ele) e o
-- motorista recebe o valor da corrida cheio.
-- Exemplo: corrida de R$ 10,00 -> passageiro paga R$ 10,70, motorista fica com
-- R$ 10,00 e a plataforma fica com R$ 0,70.
-- Em dinheiro ou Pix direto, o passageiro paga o total ao motorista e os R$ 0,70
-- saem do crédito dele (como já acontecia com a comissão). No Pix pela
-- plataforma com divisão, os R$ 0,70 vão direto para a plataforma.
-- A coluna commission_percent continua existindo, mas não é mais usada.

alter table public.platform_settings
  add column app_fee numeric(10,2) not null default 0.70 check (app_fee between 0 and 10);
grant update (app_fee) on public.platform_settings to authenticated;
comment on column public.platform_settings.commission_percent is 'Não usado: a taxa do app agora é fixa, ver app_fee';

-- Cada corrida guarda a taxa do dia em que foi pedida. Corridas antigas ou já
-- em andamento ficam com 0 e não mudam de valor.
alter table public.rides
  add column app_fee numeric(10,2) not null default 0;

-- Cotação: o preço que o passageiro vê já inclui a taxa do app (e a taxa de
-- cancelamento antiga, quando houver).
create or replace function public.quote_ride(p_category text, p_pickup_lat double precision, p_pickup_lng double precision,
  p_dest_lat double precision, p_dest_lng double precision, p_route_km numeric default null)
returns table(distance_km numeric, fare numeric, debt numeric) -- fare é o total que o passageiro paga
language plpgsql stable security definer set search_path=''
as $$
declare d numeric := public.fee_due(auth.uid()); fee numeric;
begin
  perform public.require_active_user();
  select s.app_fee into strict fee from public.platform_settings s where s.id=1;
  return query select f.distance_km, f.fare+fee+d, d from public.compute_fare(p_category,p_pickup_lat,p_pickup_lng,p_dest_lat,p_dest_lng,p_route_km) f;
end $$;

-- Pedir a corrida e mudar o destino: o total inclui a taxa guardada na corrida.
do $$
declare a text := pg_get_functiondef('public.request_ride(text,text,text,text,double precision,double precision,double precision,double precision,numeric,numeric,numeric,text,text)'::regprocedure);
  b text := pg_get_functiondef('public.accept_ride(uuid)'::regprocedure);
  c text := pg_get_functiondef('public.ask_new_destination(uuid,text,double precision,double precision,numeric)'::regprocedure);
begin
  if a not like '%f record; due numeric; r public.rides;%'
    or a not like '%due := public.fee_due(me.id); f.fare := f.fare+due;%'
    or a not like '%rider_name,rider_phone,debt_fee)%'
    or a not like '%then fone end,due) returning * into r;%'
    or b not like '%public.credit_need(r.estimated_fare,r.debt_fee) > public.cash_limit(d.user_id)%'
    or c not like '%greatest(f.fare+r.debt_fee,r.estimated_fare)%'
  then raise exception 'função diferente da esperada'; end if;
  a := replace(a, 'f record; due numeric; r public.rides;', 'f record; due numeric; fee numeric; r public.rides;');
  a := replace(a, 'due := public.fee_due(me.id); f.fare := f.fare+due;',
    'due := public.fee_due(me.id); select s.app_fee into strict fee from public.platform_settings s where s.id=1; f.fare := f.fare+fee+due;');
  a := replace(a, 'rider_name,rider_phone,debt_fee)', 'rider_name,rider_phone,debt_fee,app_fee)');
  a := replace(a, 'then fone end,due) returning * into r;', 'then fone end,due,fee) returning * into r;');
  execute a;
  -- o crédito precisa cobrir só a taxa do app e a taxa de cancelamento a devolver
  execute replace(b, 'public.credit_need(r.estimated_fare,r.debt_fee) > public.cash_limit(d.user_id)',
    '(r.app_fee+r.debt_fee) > public.cash_limit(d.user_id)');
  execute replace(c, 'greatest(f.fare+r.debt_fee,r.estimated_fare)',
    'greatest(f.fare+r.app_fee+r.debt_fee,r.estimated_fare)');
end $$;

-- Crédito do motorista: agora ele só precisa cobrir a taxa fixa (e a taxa de
-- cancelamento antiga, quando houver), não importa o valor da corrida.
-- cash_limit passa a ser o crédito disponível; nulo = sem exigência de crédito.
create or replace function public.cash_limit(p_driver uuid)
returns numeric language sql stable security definer set search_path=''
as $$ select case when not s.cash_requires_credit then null
  else greatest(public.wallet_balance(p_driver),0) end from public.platform_settings s where s.id=1 $$;

create or replace function public.credit_need(p_fare numeric, p_debt numeric)
returns numeric language sql stable security definer set search_path=''
as $$ select s.app_fee+p_debt from public.platform_settings s where s.id=1 $$;

-- Lista de corridas do motorista: mostra também a taxa guardada, para o app
-- dizer quanto ele recebe, e só chama quem tem crédito para a taxa.
drop function public.available_rides(double precision,double precision);
create function public.available_rides(p_lat double precision default null, p_lng double precision default null)
returns table(id uuid, origin_text text, destination_text text, category text, payment_method text,
  distance_km numeric, estimated_fare numeric, app_fee numeric, debt_fee numeric, km_to_pickup numeric, created_at timestamptz)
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
        case when exists(select 1 from public.ride_deliveries e where e.ride_id=r.id) then 'delivery' else r.category end,
        r.payment_method,r.distance_km,r.estimated_fare,r.app_fee,r.debt_fee,
        round(public.straight_km(p_lat,p_lng,r.pickup_lat,r.pickup_lng)::numeric,1) as km, r.created_at
      from public.rides r
      where r.status='requested' and r.category=d.vehicle_type and r.passenger_id<>me.id and not exists(select 1 from public.ride_ratings z where z.stars=1
          and ((z.rater_id=me.id and z.rated_id=r.passenger_id) or (z.rater_id=r.passenger_id and z.rated_id=me.id)))
        and r.created_at > now()-interval '90 seconds'
        and (r.payment_method='cash' or not direct or d.pix_key is not null)
        and ((r.payment_method='pix' and not direct) or can_cash is null or (r.app_fee+r.debt_fee) <= can_cash)) x
    where x.km <= least(radius, case when x.created_at > now()-interval '15 seconds' then 1.5
      when x.created_at > now()-interval '35 seconds' then 3 else 5 end) order by x.km, x.created_at limit 20;
end $$;
revoke all on function public.available_rides(double precision,double precision) from public, anon;
grant execute on function public.available_rides(double precision,double precision) to authenticated, service_role;

-- Fechar a corrida: a taxa da plataforma é a fixa guardada na corrida e o
-- motorista fica com o resto, ou seja, o valor da corrida cheio.
create or replace function public.advance_ride(p_ride uuid, p_to public.ride_status)
returns public.rides language plpgsql security definer set search_path=''
as $$
declare r public.rides; s public.platform_settings; paid boolean; direct boolean := false;
begin
  perform public.require_active_user();
  select * into r from public.rides where id=p_ride for update;
  if not found or r.driver_id is distinct from auth.uid() then
    raise exception 'Corrida não encontrada' using errcode='42501'; end if;
  if r.status=p_to and p_to in ('arrived','in_progress','completed') then return r; end if;
  if (r.status,p_to) not in (('accepted','arrived'),('arrived','in_progress'),('in_progress','completed')) then
    raise exception 'Mudança de status não permitida (% para %)', r.status, p_to; end if;
  select * into strict s from public.platform_settings where id=1;
  if r.payment_method='pix' then
    paid := r.paid_direct_at is not null or exists(select 1 from public.payment_records where ride_id=r.id and status='approved');
    -- Pix direto: o passageiro paga no destino; finalizar é o motorista dizendo que recebeu
    if not paid and p_to='completed' and s.pix_direct then direct := true; paid := true; end if;
    if not paid and p_to='in_progress' and s.pix_required_before_start and not s.pix_direct then
      raise exception 'Aguardando o pagamento Pix do passageiro'; end if;
    if not paid and p_to='completed' then
      raise exception 'O pagamento Pix ainda não foi confirmado'; end if;
  end if;
  update public.rides set status=p_to, updated_at=now(), paid_direct_at=case when direct then now() else paid_direct_at end,
    completed_at=case when p_to='completed' then now() end,
    final_fare=case when p_to='completed' then estimated_fare end,
    platform_fee=case when p_to='completed' then app_fee end,
    driver_net=case when p_to='completed' then estimated_fare-debt_fee-app_fee end
    where id=p_ride returning * into r;
  if p_to='completed' and (r.payment_method='cash' or r.paid_direct_at is not null) then
    insert into public.payment_records(ride_id,provider,method,amount,status,paid_at)
    values(r.id,case when r.payment_method='cash' then 'cash' else 'direct' end,
      case when r.payment_method='cash' then 'cash' else 'pix_direct' end,r.final_fare,'approved',coalesce(r.paid_direct_at,now()));
  end if;
  return r;
end $$;

-- A mesma conta no fechamento, para qualquer caminho que conclua a corrida;
-- a taxa de cancelamento continua igual.
create or replace function public.ride_cancel_fee()
returns trigger language plpgsql security definer set search_path=''
as $$
declare s public.platform_settings; near boolean;
begin
  if new.status is not distinct from old.status then return new; end if;
  if new.status='completed' then
    new.platform_fee := new.app_fee;
    new.driver_net := new.estimated_fare-new.debt_fee-new.app_fee;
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

-- Pix pela plataforma com divisão: a parte da plataforma é a taxa fixa.
create or replace function public.pix_prepare(p_ride uuid, p_user uuid, p_split boolean default true)
returns public.payment_records language plpgsql security definer set search_path=''
as $$
declare r public.rides; x public.payment_records; seller text; fee numeric;
begin
  select * into r from public.rides where id=p_ride for update;
  if not found or r.passenger_id <> p_user
     or exists(select 1 from public.profiles where id=p_user and is_blocked) then
    raise exception 'Corrida não encontrada' using errcode='42501'; end if;
  if r.payment_method <> 'pix' then raise exception 'Esta corrida não é paga com Pix'; end if;
  if r.status not in ('arrived','in_progress') then
    raise exception 'O Pix é liberado quando o motorista chega'; end if;
  select * into x from public.payment_records where ride_id=p_ride
    and status in ('creating','pending','approved') for update;
  if found then
    if x.status='approved' or (x.status='pending' and x.expires_at > now()+interval '1 minute')
       or (x.status='creating' and x.created_at > now()-interval '4 minutes') then return x; end if;
    -- o worker confirma no provedor que a cobrança antiga morreu
    update public.payment_records set status='cancel_pending', next_attempt_at=now(), attempts=0,
      updated_at=now() where id=x.id;
  end if;
  if (select s.pix_direct from public.platform_settings s where s.id=1) then
    raise exception 'O Pix desta corrida é pago direto ao motorista. Atualize o aplicativo'; end if;
  if p_split then
    select mp_user_id into seller from public.mp_sellers where driver_id=r.driver_id and active;
    if seller is not null then fee := r.app_fee; end if;
  end if;
  -- mínimo do Mercado Pago é 30 min; a folga cobre novas tentativas de criação
  insert into public.payment_records(ride_id,provider,method,amount,status,expires_at,mp_seller,application_fee)
  values(p_ride,'mercadopago','pix',r.estimated_fare,'creating',
    date_trunc('second',now())+interval '36 minutes',seller,fee) returning * into x;
  return x;
end $$;

-- Carteira do motorista: o aplicativo mostra a taxa fixa, não mais o percentual.
drop function public.my_wallet();
create function public.my_wallet()
returns table(balance numeric, cash_limit numeric, min_topup numeric, min_payout numeric, app_fee numeric)
language sql stable security definer set search_path=''
as $$ select public.wallet_balance(auth.uid()), round(public.cash_limit(auth.uid()),2), s.min_topup, s.min_payout, s.app_fee
  from public.platform_settings s where s.id=1 and auth.uid() is not null $$;
revoke all on function public.my_wallet() from public, anon;
grant execute on function public.my_wallet() to authenticated, service_role;

commit;
