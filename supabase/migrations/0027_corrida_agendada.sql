-- Corrida marcada: o servidor pede sozinho perto da hora, pelo preço combinado.
create table public.scheduled_rides (
  id uuid primary key default gen_random_uuid(),
  passenger_id uuid not null references public.profiles(id) on delete cascade,
  when_at timestamptz not null,
  category text not null check (category in ('moto','car','delivery')),
  origin_text text not null check (length(origin_text) between 2 and 300),
  destination_text text not null check (length(destination_text) between 2 and 300),
  pickup_lat double precision not null, pickup_lng double precision not null,
  destination_lat double precision not null, destination_lng double precision not null,
  route_km numeric, payment_method text not null check (payment_method in ('pix','cash')),
  pack jsonb, fare numeric(10,2) not null,
  status text not null default 'scheduled' check (status in ('scheduled','called','done','failed','cancelled')),
  ride_id uuid references public.rides(id) on delete set null,
  last_try timestamptz, note text, created_at timestamptz not null default now()
);
create index on public.scheduled_rides(when_at) where status in ('scheduled','called');
create index on public.scheduled_rides(passenger_id);
alter table public.scheduled_rides enable row level security;
revoke all on public.scheduled_rides from anon, authenticated;
grant select on public.scheduled_rides to authenticated;
create policy scheduled_own on public.scheduled_rides for select to authenticated using (passenger_id = (select auth.uid()));

create function public.schedule_ride(p_when timestamptz, p_category text, p_origin_text text, p_destination_text text, p_payment_method text,
  p_pickup_lat double precision, p_pickup_lng double precision, p_dest_lat double precision, p_dest_lng double precision,
  p_expected_fare numeric, p_route_km numeric default null, p_pack jsonb default null) returns public.scheduled_rides
language plpgsql security definer set search_path to '' as $$
declare me public.profiles := public.require_active_user(); f record; r public.scheduled_rides; fone text;
begin
  if me.role='admin' then raise exception 'Conta de administrador não pede corrida' using errcode='42501'; end if;
  if p_when is null or p_when < now()+interval '30 minutes' then raise exception 'Escolha um horário daqui a pelo menos 30 minutos'; end if;
  if p_when > now()+interval '7 days' then raise exception 'Dá para agendar até 7 dias antes'; end if;
  if p_category is null or p_category not in ('moto','car','delivery') then raise exception 'Categoria inválida'; end if;
  if p_payment_method is null or p_payment_method not in ('pix','cash') then raise exception 'Forma de pagamento inválida'; end if;
  if length(trim(coalesce(p_origin_text,''))) not between 2 and 300 or length(trim(coalesce(p_destination_text,''))) not between 2 and 300 then raise exception 'Informe origem e destino'; end if;
  if p_category='delivery' then
    fone := regexp_replace(coalesce(p_pack->>'phone',''),'\D','','g');
    if length(trim(coalesce(p_pack->>'item',''))) not between 2 and 80 then raise exception 'Diga o que vai ser entregue'; end if;
    if length(trim(coalesce(p_pack->>'name',''))) not between 2 and 60 or length(fone) not between 10 and 13 then raise exception 'Informe o nome e o telefone com DDD de quem vai receber'; end if;
    if coalesce(p_pack->>'payer','') not in ('sender','receiver') then raise exception 'Escolha quem paga a entrega'; end if;
    p_pack := jsonb_build_object('item',trim(p_pack->>'item'),'name',trim(p_pack->>'name'),'phone',fone,'payer',p_pack->>'payer');
  else p_pack := null; end if;
  perform pg_advisory_xact_lock(hashtext('agenda'||me.id));
  if (select count(*) from public.scheduled_rides where passenger_id=me.id and status in ('scheduled','called')) >= 3 then raise exception 'Você já tem 3 corridas marcadas'; end if;
  if exists(select 1 from public.scheduled_rides where passenger_id=me.id and status in ('scheduled','called') and abs(extract(epoch from when_at-p_when)) < 1800) then raise exception 'Você já marcou uma corrida perto desse horário'; end if;
  if (select count(*) from public.scheduled_rides where passenger_id=me.id and created_at > now()-interval '1 day') >= 12 then raise exception 'Muitos agendamentos hoje. Tente amanhã'; end if;
  select * into f from public.compute_fare(case p_category when 'car' then 'car' else 'moto' end,p_pickup_lat,p_pickup_lng,p_dest_lat,p_dest_lng,p_route_km);
  if p_expected_fare is distinct from f.fare then raise exception 'O valor da corrida mudou. Calcule novamente'; end if;
  insert into public.scheduled_rides(passenger_id,when_at,category,origin_text,destination_text,pickup_lat,pickup_lng,destination_lat,destination_lng,route_km,payment_method,pack,fare)
    values(me.id,p_when,p_category,trim(p_origin_text),trim(p_destination_text),p_pickup_lat,p_pickup_lng,p_dest_lat,p_dest_lng,p_route_km,p_payment_method,p_pack,f.fare) returning * into r;
  return r;
end $$;

create function public.cancel_schedule(p_id uuid) returns void language plpgsql security definer set search_path to '' as $$
begin
  update public.scheduled_rides set status='cancelled' where id=p_id and passenger_id=auth.uid() and status='scheduled';
  if not found then raise exception 'Este agendamento não pode mais ser cancelado. Se a corrida já foi pedida, cancele nela'; end if;
end $$;

-- Roda a cada minuto: chama 10 minutos antes e insiste até 10 minutos depois da hora.
create function public.run_schedules() returns integer language plpgsql security definer set search_path to '' as $$
declare s public.scheduled_rides; o public.rides; r public.rides; q record; due numeric; n integer := 0; old text := current_setting('request.jwt.claims',true);
begin
  for s in select * from public.scheduled_rides where status in ('scheduled','called') and when_at <= now()+interval '10 minutes' order by when_at for update skip locked loop
    if s.ride_id is not null then
      select * into o from public.rides where id=s.ride_id;
      if o.status='requested' then continue; end if;
      if o.status in ('accepted','arrived','in_progress') then continue; end if;
      if o.status='completed' then update public.scheduled_rides set status='done' where id=s.id; continue; end if;
      -- o passageiro desistiu: não insiste. Sem motorista, ou motorista que cancelou: tenta de novo
      if o.cancelled_by=s.passenger_id and o.cancel_reason is distinct from 'Nenhum motorista disponível' or o.cancel_reason='Passageiro não apareceu' then
        update public.scheduled_rides set status='cancelled' where id=s.id; continue; end if;
    end if;
    if now() > s.when_at+interval '10 minutes' then update public.scheduled_rides set status='failed' where id=s.id; continue; end if;
    if s.last_try > now()-interval '150 seconds' then continue; end if;
    begin
      perform set_config('request.jwt.claims',json_build_object('sub',s.passenger_id,'role','authenticated')::text,true);
      select * into q from public.compute_fare(case s.category when 'car' then 'car' else 'moto' end,s.pickup_lat,s.pickup_lng,s.destination_lat,s.destination_lng,s.route_km);
      due := public.fee_due(s.passenger_id);
      if s.category='delivery' then
        r := public.request_delivery(s.origin_text,s.destination_text,s.payment_method,s.pickup_lat,s.pickup_lng,s.destination_lat,s.destination_lng,q.fare+due,
          s.pack->>'item',s.pack->>'name',s.pack->>'phone',s.pack->>'payer',s.route_km,null);
      else
        r := public.request_ride(s.origin_text,s.destination_text,s.category,s.payment_method,s.pickup_lat,s.pickup_lng,s.destination_lat,s.destination_lng,q.fare+due,s.route_km,null,null,null);
      end if;
      if r.estimated_fare is distinct from s.fare+due then update public.rides set estimated_fare=s.fare+due where id=r.id; end if;
      update public.scheduled_rides set status='called', ride_id=r.id, last_try=now(), note=null where id=s.id;
      n := n+1;
    exception when others then
      update public.scheduled_rides set last_try=now(), note=left(sqlerrm,200) where id=s.id;
    end;
    perform set_config('request.jwt.claims',coalesce(old,''),true);
  end loop;
  return n;
end $$;

-- conta excluída ou bloqueada perde os agendamentos
create function public.drop_schedules() returns trigger language plpgsql security definer set search_path to '' as $$
begin delete from public.scheduled_rides where passenger_id=new.id and status in ('scheduled','called','failed','cancelled'); return null; end $$;
create trigger profiles_drop_schedules after update of is_blocked on public.profiles for each row when (new.is_blocked and not old.is_blocked) execute function public.drop_schedules();

revoke all on function public.schedule_ride(timestamptz,text,text,text,text,double precision,double precision,double precision,double precision,numeric,numeric,jsonb), public.cancel_schedule(uuid), public.run_schedules(), public.drop_schedules() from public, anon, authenticated;
grant execute on function public.schedule_ride(timestamptz,text,text,text,text,double precision,double precision,double precision,double precision,numeric,numeric,jsonb), public.cancel_schedule(uuid) to authenticated;
do $$ begin if exists(select 1 from pg_extension where extname='pg_cron') then perform cron.schedule('fornos-corridas-marcadas','* * * * *','select public.run_schedules()'); end if; end $$;
