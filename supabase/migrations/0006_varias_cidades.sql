-- Várias cidades: o motorista só vê corridas com embarque perto dele.
alter table public.platform_settings
  add column driver_radius_km numeric(5,1) not null default 10 check (driver_radius_km between 1 and 100);
grant update (driver_radius_km) on public.platform_settings to authenticated;

create or replace function public.available_rides(p_lat double precision default null, p_lng double precision default null)
returns table(id uuid, origin_text text, destination_text text, category text, payment_method text,
  distance_km numeric, estimated_fare numeric, km_to_pickup numeric, created_at timestamptz)
language plpgsql stable security definer set search_path=''
as $$
declare me public.profiles := public.require_active_user(); d public.drivers; radius numeric;
begin
  select * into d from public.drivers where user_id=me.id;
  if not found or not d.approved or not d.is_online then return; end if;
  if p_lat is null or p_lng is null then p_lat := d.current_lat; p_lng := d.current_lng; end if;
  if p_lat is null or p_lng is null then return; end if;   -- sem GPS não dá para saber o que está perto
  select s.driver_radius_km into strict radius from public.platform_settings s where s.id=1;
  return query
    select x.* from (
      select r.id,r.origin_text,r.destination_text,r.category,r.payment_method,r.distance_km,r.estimated_fare,
        round(public.straight_km(p_lat,p_lng,r.pickup_lat,r.pickup_lng)::numeric,1) as km, r.created_at
      from public.rides r
      where r.status='requested' and r.category=d.vehicle_type
        and r.created_at > now()-interval '20 minutes') x
    where x.km <= radius
    order by x.km, x.created_at
    limit 20;
end $$;
