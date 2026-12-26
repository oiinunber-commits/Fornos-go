begin;
-- Tabela de preços para ganhar da 99 em Paragominas (referências reais de
-- 2026-12-26, rota de ~3 km: 99 moto R$ 8,20, Pop R$ 11,00, entrega R$ 5,70).
-- A taxa fixa de R$ 0,70 continua dentro do preço total e o motorista recebe
-- o resto cheio. Exemplos com a tabela nova (passageiro / motorista):
--   Moto:    2 km R$ 5,80 / R$ 5,10 · 3 km R$ 6,90 / R$ 6,20 · 5 km R$ 9,10 / R$ 8,40
--   Carro:   2 km R$ 8,15 / R$ 7,45 · 3 km R$ 9,90 / R$ 9,20 · 5 km R$ 13,40 / R$ 12,70
--   Entrega: 2 km R$ 4,50 / R$ 3,80 · 3 km R$ 5,00 / R$ 4,30 · 5 km R$ 7,20 / R$ 6,50
-- O preço inicial cobre o primeiro km; depois soma por km.
-- O acréscimo automático de chuva/pico (+20%) fica desligado: ele fazia a
-- AEL perder da 99. O preço continua fechado, mostrado antes de pedir.
-- O administrador pode religar no painel se um dia quiser.

alter table public.platform_settings
  add column delivery_discount numeric(10,2) not null default 1.90 check (delivery_discount between 0 and 20),
  add column delivery_min_fare numeric(10,2) not null default 4.50 check (delivery_min_fare between 0 and 50);
grant update (delivery_discount, delivery_min_fare) on public.platform_settings to authenticated;

update public.platform_settings set
  moto_base = 4.00, per_km = 1.10, moto_free_km = 1,
  car_base = 5.70, car_per_km = 1.75, car_free_km = 1,
  surge_on = false,
  delivery_discount = 1.90, delivery_min_fare = 4.50
where id = 1;

-- Preço próprio de cidade, se existir, segue a mesma tabela para não
-- sobrescrever o ajuste em Paragominas.
update public.city_prices set
  moto_base = 4.00, per_km = 1.10, car_base = 5.70, car_per_km = 1.75;

-- Padrões para instalações novas.
alter table public.platform_settings
  alter column moto_base set default 4.00,
  alter column per_km set default 1.10,
  alter column car_base set default 5.70,
  alter column car_per_km set default 1.75,
  alter column moto_free_km set default 1,
  alter column car_free_km set default 1;

-- A entrega tem desconto sobre o preço da moto, então o acréscimo interno
-- pode ser negativo (desconto), dentro de um limite seguro.
do $$
declare a text := pg_get_functiondef('public.request_ride(text,text,text,text,double precision,double precision,double precision,double precision,numeric,numeric,numeric,text,text,numeric,numeric)'::regprocedure);
begin
  if a not like '%if coalesce(p_extra_fee,0) not between 0 and 50 then%' then
    raise exception 'função diferente da esperada';
  end if;
  execute replace(a, 'if coalesce(p_extra_fee,0) not between 0 and 50 then',
                     'if coalesce(p_extra_fee,0) not between -10 and 50 then');
end $$;

-- Entrega: preço da moto menos o desconto, com valor mínimo para o
-- motorista não fazer entrega curta por quase nada. Pacote médio/grande
-- continua com o acréscimo configurado no painel.
create or replace function public.request_delivery(p_origin_text text, p_destination_text text, p_payment_method text,
  p_pickup_lat double precision, p_pickup_lng double precision, p_dest_lat double precision, p_dest_lng double precision, p_expected_fare numeric,
  p_item text, p_receiver_name text, p_receiver_phone text, p_payer text, p_route_km numeric default null, p_change_for numeric default null,
  p_size text default 'small', p_offer_fare numeric default null)
returns public.rides language plpgsql security definer set search_path=''
as $$
declare r public.rides; fone text := regexp_replace(coalesce(p_receiver_phone,''),'\D','','g'); extra numeric; st public.platform_settings; f record;
begin
  perform public.require_active_user();
  if length(trim(coalesce(p_item,''))) not between 2 and 80 then raise exception 'Diga o que vai ser entregue'; end if;
  if length(trim(coalesce(p_receiver_name,''))) not between 2 and 60 or length(fone) not between 10 and 13 then
    raise exception 'Informe o nome e o telefone com DDD de quem vai receber'; end if;
  if p_payer is null or p_payer not in ('sender','receiver') then raise exception 'Escolha quem paga a entrega'; end if;
  if coalesce(p_size,'small') not in ('small','medium','large') then raise exception 'Escolha o tamanho do pacote'; end if;
  select * into strict st from public.platform_settings s where s.id=1;
  select * into f from public.compute_fare('moto',p_pickup_lat,p_pickup_lng,p_dest_lat,p_dest_lng,p_route_km);
  extra := greatest(
    (case coalesce(p_size,'small') when 'medium' then st.delivery_medium_fee when 'large' then st.delivery_large_fee else 0 end)
      - st.delivery_discount,
    st.delivery_min_fare - (f.fare + st.app_fee));
  r := public.request_ride(p_origin_text,p_destination_text,'moto',p_payment_method,p_pickup_lat,p_pickup_lng,p_dest_lat,p_dest_lng,p_expected_fare,p_route_km,p_change_for,null,null,p_offer_fare,extra);
  insert into public.ride_deliveries(ride_id,item,receiver_name,receiver_phone,payer,size,confirm_code)
  values(r.id,trim(p_item),trim(p_receiver_name),fone,p_payer,coalesce(p_size,'small'),
    lpad((floor(random()*10000))::integer::text,4,'0'));
  return r;
end $$;
revoke all on function public.request_delivery(text,text,text,double precision,double precision,double precision,double precision,numeric,text,text,text,text,numeric,numeric,text,numeric) from public, anon;
grant execute on function public.request_delivery(text,text,text,double precision,double precision,double precision,double precision,numeric,text,text,text,text,numeric,numeric,text,numeric) to authenticated;

commit;
