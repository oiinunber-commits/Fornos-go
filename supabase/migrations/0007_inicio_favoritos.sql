-- Motorista em corrida não recebe novas ofertas.
create or replace function public.available_rides(p_lat double precision default null, p_lng double precision default null)
returns table(id uuid, origin_text text, destination_text text, category text, payment_method text,
  distance_km numeric, estimated_fare numeric, km_to_pickup numeric, created_at timestamptz)
language plpgsql stable security definer set search_path=''
as $$
declare me public.profiles := public.require_active_user(); d public.drivers; radius numeric;
begin
  select * into d from public.drivers where user_id=me.id;
  if not found or not d.approved or not d.is_online then return; end if;
  if exists(select 1 from public.rides a where a.driver_id=me.id and a.status in ('accepted','arrived','in_progress')) then return; end if;
  if p_lat is null or p_lng is null then p_lat := d.current_lat; p_lng := d.current_lng; end if;
  if p_lat is null or p_lng is null then return; end if;
  select s.driver_radius_km into strict radius from public.platform_settings s where s.id=1;
  return query
    select x.* from (
      select r.id,r.origin_text,r.destination_text,r.category,r.payment_method,r.distance_km,r.estimated_fare,
        round(public.straight_km(p_lat,p_lng,r.pickup_lat,r.pickup_lng)::numeric,1) as km, r.created_at
      from public.rides r
      where r.status='requested' and r.category=d.vehicle_type
        and r.created_at > now()-interval '20 minutes') x
    where x.km <= radius order by x.km, x.created_at limit 20;
end $$;

-- Motoristas livres por perto, para o mapa. Sem nome nem id, e com posição aproximada (~100 m).
create or replace function public.nearby_drivers(p_lat double precision, p_lng double precision)
returns table(category text, lat double precision, lng double precision)
language plpgsql stable security definer set search_path=''
as $$
declare radius numeric;
begin
  perform public.require_active_user();
  if p_lat is null or p_lng is null then return; end if;
  select s.driver_radius_km into strict radius from public.platform_settings s where s.id=1;
  return query
    select d.vehicle_type, round(d.current_lat::numeric,3)::double precision, round(d.current_lng::numeric,3)::double precision
    from public.drivers d join public.profiles p on p.id=d.user_id
    where d.approved and d.is_online and not p.is_blocked and d.updated_at > now()-interval '3 minutes'
      and d.current_lat is not null and public.straight_km(p_lat,p_lng,d.current_lat,d.current_lng) <= radius
      and not exists(select 1 from public.rides r where r.driver_id=d.user_id and r.status in ('accepted','arrived','in_progress'))
    order by public.straight_km(p_lat,p_lng,d.current_lat,d.current_lng) limit 10;
end $$;
revoke all on function public.nearby_drivers(double precision,double precision) from public, anon, authenticated;
grant execute on function public.nearby_drivers(double precision,double precision) to authenticated, service_role;

create table public.saved_places (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  place text not null check (length(place) between 2 and 300),
  lat double precision not null check (lat between -90 and 90),
  lng double precision not null check (lng between -180 and 180),
  created_at timestamptz not null default now(),
  unique(user_id, place)
);
alter table public.saved_places enable row level security;
revoke all on public.saved_places from anon, authenticated;
grant select, delete on public.saved_places to authenticated;
grant insert (place, lat, lng) on public.saved_places to authenticated;
grant all on public.saved_places to service_role;
create policy "own places read" on public.saved_places for select to authenticated using (user_id=auth.uid());
create policy "own places insert" on public.saved_places for insert to authenticated with check (user_id=auth.uid());
create policy "own places delete" on public.saved_places for delete to authenticated using (user_id=auth.uid());

-- Contato de suporte mostrado no Menu. Vazio = botão escondido.
alter table public.platform_settings add column support_whatsapp text
  check (support_whatsapp ~ '^[0-9]{12,13}$');
grant update (support_whatsapp) on public.platform_settings to authenticated;
