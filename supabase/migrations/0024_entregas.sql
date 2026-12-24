-- Entregas: uma corrida de moto que leva um pacote. O preço, o crédito e o pagamento seguem as regras da moto.
create table public.ride_deliveries (
  ride_id uuid primary key references public.rides(id) on delete cascade,
  item text not null check (length(item) <= 80),
  receiver_name text not null check (length(receiver_name) <= 60),
  receiver_phone text not null check (length(receiver_phone) <= 13),
  payer text not null check (payer in ('sender','receiver'))
);
alter table public.ride_deliveries enable row level security;
revoke all on public.ride_deliveries from anon, authenticated;
grant select on public.ride_deliveries to authenticated;
grant all on public.ride_deliveries to service_role;
-- quem envia vê sempre; o motorista, só durante a entrega
create policy "delivery participants read" on public.ride_deliveries for select to authenticated using (exists(select 1 from public.rides r
  where r.id=ride_id and (r.passenger_id=(select auth.uid()) or (r.driver_id=(select auth.uid()) and r.status in ('accepted','arrived','in_progress')))));

create function public.request_delivery(p_origin_text text, p_destination_text text, p_payment_method text,
  p_pickup_lat double precision, p_pickup_lng double precision, p_dest_lat double precision, p_dest_lng double precision, p_expected_fare numeric,
  p_item text, p_receiver_name text, p_receiver_phone text, p_payer text, p_route_km numeric default null, p_change_for numeric default null)
returns public.rides language plpgsql security definer set search_path=''
as $$
declare r public.rides; fone text := regexp_replace(coalesce(p_receiver_phone,''),'\D','','g');
begin
  perform public.require_active_user();
  if length(trim(coalesce(p_item,''))) not between 2 and 80 then raise exception 'Diga o que vai ser entregue'; end if;
  if length(trim(coalesce(p_receiver_name,''))) not between 2 and 60 or length(fone) not between 10 and 13 then
    raise exception 'Informe o nome e o telefone com DDD de quem vai receber'; end if;
  if p_payer is null or p_payer not in ('sender','receiver') then raise exception 'Escolha quem paga a entrega'; end if;
  r := public.request_ride(p_origin_text,p_destination_text,'moto',p_payment_method,p_pickup_lat,p_pickup_lng,p_dest_lat,p_dest_lng,p_expected_fare,p_route_km,p_change_for,null,null);
  insert into public.ride_deliveries values(r.id,trim(p_item),trim(p_receiver_name),fone,p_payer);
  return r;
end $$;
revoke all on function public.request_delivery(text,text,text,double precision,double precision,double precision,double precision,numeric,text,text,text,text,numeric,numeric) from public, anon;
grant execute on function public.request_delivery(text,text,text,double precision,double precision,double precision,double precision,numeric,text,text,text,text,numeric,numeric) to authenticated;

-- a lista do motorista diz quando é entrega
do $$
declare a text := pg_get_functiondef('public.available_rides(double precision,double precision)'::regprocedure);
  old text := 'r.id,r.origin_text,r.destination_text,r.category,';
begin
  if strpos(a, old) = 0 then raise exception 'available_rides mudou'; end if;
  execute replace(a, old, 'r.id,r.origin_text,r.destination_text,case when exists(select 1 from public.ride_deliveries e where e.ride_id=r.id) then ''delivery'' else r.category end,');
end $$;

-- conta excluída: o nome e o telefone de quem recebeu também saem
create or replace function public.clear_client_details()
returns trigger language plpgsql security definer set search_path=''
as $$
begin
  update public.client_details set birth_date=null, address=null, emergency_name=null, emergency_phone=null, photo_path=null, updated_at=now() where user_id=new.id;
  update public.drivers set insurance_company=null, insurance_until=null, insurance_path=null where user_id=new.id;
  update public.ride_deliveries e set item='', receiver_name='', receiver_phone='' from public.rides r where r.id=e.ride_id and r.passenger_id=new.id;
  return new;
end $$;

update public.platform_settings set commission_percent=5, min_topup=5, updated_at=now() where id=1;
