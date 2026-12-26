begin;
-- Agendar corrida: o passageiro marca dia e hora, e a corrida só é liberada
-- para os motoristas 20 minutos antes do horário marcado. Antes disso ela fica
-- guardada, sem travar ninguém: o passageiro pode pedir outra corrida normal,
-- pode cancelar o agendamento de graça, e nenhum motorista vê a corrida.
-- O preço é o mesmo de sempre, com a taxa de R$ 0,70 dentro do total, e o
-- pagamento acontece do jeito normal, na hora da corrida (nada é cobrado antes).
-- Se nenhum motorista aceitar até 15 minutos depois do horário, o agendamento
-- é cancelado sozinho, sem custo para o passageiro.

alter table public.rides
  add column scheduled_for timestamptz;
comment on column public.rides.scheduled_for is 'Horário marcado pelo passageiro; nulo = corrida para agora';

-- Uma corrida ativa por passageiro continua valendo, mas a agendada que ainda
-- não foi liberada não conta: dá para agendar para amanhã e pedir uma hoje.
drop index if exists public.rides_one_active_per_passenger;
create unique index rides_one_active_per_passenger on public.rides(passenger_id)
  where status in ('accepted','arrived','in_progress')
     or (status = 'requested' and scheduled_for is null);

-- Agendar é pedir a corrida normal e guardar o horário nela. Assim preço,
-- taxa do app, crédito do motorista e Pix continuam exatamente como já eram.
create or replace function public.schedule_ride(p_origin_text text, p_destination_text text,
  p_category text, p_payment_method text,
  p_pickup_lat double precision, p_pickup_lng double precision,
  p_dest_lat double precision, p_dest_lng double precision, p_expected_fare numeric,
  p_scheduled_for timestamptz,
  p_route_km numeric default null, p_change_for numeric default null,
  p_rider_name text default null, p_rider_phone text default null)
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
    p_route_km, p_change_for, p_rider_name, p_rider_phone);
  update public.rides set scheduled_for = p_scheduled_for, updated_at = now()
    where id = r.id returning * into r;
  return r;
end $$;
revoke all on function public.schedule_ride(text,text,text,text,double precision,double precision,double precision,double precision,numeric,timestamptz,numeric,numeric,text,text) from public, anon;
grant execute on function public.schedule_ride(text,text,text,text,double precision,double precision,double precision,double precision,numeric,timestamptz,numeric,numeric,text,text) to authenticated;

-- Lista do motorista: a agendada só aparece a partir de 20 minutos antes do
-- horário, e some 15 minutos depois se ninguém aceitar. A corrida normal
-- continua aparecendo só nos primeiros 90 segundos, como já era.
drop function public.available_rides(double precision,double precision);
create function public.available_rides(p_lat double precision default null, p_lng double precision default null)
returns table(id uuid, origin_text text, destination_text text, category text, payment_method text,
  distance_km numeric, estimated_fare numeric, app_fee numeric, debt_fee numeric, km_to_pickup numeric,
  created_at timestamptz, scheduled_for timestamptz)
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
        round(public.straight_km(p_lat,p_lng,r.pickup_lat,r.pickup_lng)::numeric,1) as km, r.created_at, r.scheduled_for
      from public.rides r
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

-- Aceitar: a agendada não pode ser aceita antes da janela, nem depois que ela
-- fecha. A corrida normal continua expirando em 90 segundos.
do $$
declare b text := pg_get_functiondef('public.accept_ride(uuid)'::regprocedure);
begin
  if b not like '%if r.created_at <= now()-interval ''90 seconds'' then raise exception ''Esta corrida expirou''; end if;%'
  then raise exception 'função diferente da esperada'; end if;
  execute replace(b,
    'if r.created_at <= now()-interval ''90 seconds'' then raise exception ''Esta corrida expirou''; end if;',
    'if r.scheduled_for is not null and now() < r.scheduled_for - interval ''20 minutes'' then raise exception ''Esta corrida é agendada e ainda não foi liberada''; end if;
  if (r.scheduled_for is null and r.created_at <= now()-interval ''90 seconds'')
     or (r.scheduled_for is not null and now() > r.scheduled_for + interval ''15 minutes'')
    then raise exception ''Esta corrida expirou''; end if;');
end $$;

-- Limpeza automática: corrida normal sem motorista expira em 90 segundos; a
-- agendada só expira 15 minutos depois do horário marcado.
create or replace function public.expire_stale_rides()
returns integer language plpgsql security definer set search_path=''
as $$
declare n integer;
begin
  update public.rides set status='cancelled', cancel_reason='Nenhum motorista disponível', updated_at=now()
    where status='requested'
      and ((scheduled_for is null and created_at <= now()-interval '90 seconds')
        or (scheduled_for is not null and scheduled_for <= now()-interval '15 minutes'));
  get diagnostics n = row_count;
  return n;
end $$;

commit;
