-- Posição ao vivo da corrida (o passageiro vê só durante a corrida) e trajeto para disputas.
create table public.ride_live_location (
  ride_id uuid primary key references public.rides(id) on delete cascade,
  lat double precision not null,
  lng double precision not null,
  accuracy_m real,
  heading real,
  recorded_at timestamptz not null
);
create table public.ride_track_points (
  ride_id uuid not null references public.rides(id) on delete cascade,
  recorded_at timestamptz not null,
  lat double precision not null,
  lng double precision not null,
  accuracy_m real,
  primary key (ride_id, recorded_at)
);
create index ride_track_points_time_idx on public.ride_track_points(recorded_at);
alter table public.ride_live_location enable row level security;
alter table public.ride_track_points enable row level security;
revoke all on public.ride_live_location, public.ride_track_points from anon, authenticated;
grant select on public.ride_live_location, public.ride_track_points to authenticated;
grant all on public.ride_live_location, public.ride_track_points to service_role;

create policy "live location for ride parties" on public.ride_live_location for select to authenticated
  using (public.is_admin() or exists(select 1 from public.rides r where r.id=ride_id
    and r.status in ('accepted','arrived','in_progress')
    and (r.passenger_id=auth.uid() or r.driver_id=auth.uid())));
create policy "track points admin only" on public.ride_track_points for select to authenticated
  using (public.is_admin());

-- Recebe um lote do aparelho (inclusive pontos guardados sem internet).
-- Devolve false quando o app deve parar de rastrear.
create or replace function public.push_location(p_points jsonb)
returns boolean language plpgsql security definer set search_path=''
as $$
declare d public.drivers; r public.rides; last record;
begin
  if jsonb_typeof(p_points) is distinct from 'array' or jsonb_array_length(p_points) > 200 then
    raise exception 'Lote de localização inválido'; end if;
  select * into d from public.drivers where user_id=auth.uid() for update;
  if not found or exists(select 1 from public.profiles where id=auth.uid() and is_blocked) then return false; end if;
  select * into r from public.rides where driver_id=d.user_id and status in ('accepted','arrived','in_progress');
  if r.id is null and not d.is_online then return false; end if;

  with valid as (
    select to_timestamp(x.at/1000) as at, x.lat, x.lng, x.acc, x.hdg
    from jsonb_to_recordset(p_points) as x(at double precision, lat double precision, lng double precision,
      acc real, hdg real, mock boolean)
    where not coalesce(x.mock,false)                       -- GPS falso declarado pelo Android
      and x.lat between -90 and 90 and x.lng between -180 and 180
      and coalesce(x.acc,0) between 0 and 200              -- impreciso demais não ajuda
      and x.at between extract(epoch from now()-interval '6 hours')*1000
                   and extract(epoch from now()+interval '1 minute')*1000
  ), track as (
    insert into public.ride_track_points(ride_id,recorded_at,lat,lng,accuracy_m)
    select r.id, at, lat, lng, acc from valid where r.id is not null and at >= r.accepted_at
    on conflict do nothing
  )
  select * into last from valid order by at desc limit 1;
  if not found then return true; end if;

  update public.drivers set current_lat=last.lat, current_lng=last.lng, updated_at=now() where user_id=d.user_id;
  if r.id is not null and last.at >= r.accepted_at then
    insert into public.ride_live_location as l(ride_id,lat,lng,accuracy_m,heading,recorded_at)
    values(r.id,last.lat,last.lng,last.acc,last.hdg,last.at)
    on conflict (ride_id) do update set lat=excluded.lat,lng=excluded.lng,accuracy_m=excluded.accuracy_m,
      heading=excluded.heading,recorded_at=excluded.recorded_at
    where excluded.recorded_at > l.recorded_at;            -- lote atrasado não volta o carro no mapa
  end if;
  return true;
end $$;

-- Terminou a corrida: some a posição ao vivo.
create or replace function public.clear_live_location()
returns trigger language plpgsql security definer set search_path=''
as $$
begin
  if new.status in ('completed','cancelled') and new.status is distinct from old.status then
    delete from public.ride_live_location where ride_id=new.id; end if;
  return null;
end $$;
create trigger rides_clear_live_location after update on public.rides
  for each row execute function public.clear_live_location();

-- Ficou offline: apaga a última posição do motorista.
create or replace function public.clear_driver_position()
returns trigger language plpgsql set search_path=''
as $$
begin
  if not new.is_online and old.is_online then new.current_lat := null; new.current_lng := null; end if;
  return new;
end $$;
create trigger drivers_clear_position before update on public.drivers
  for each row execute function public.clear_driver_position();

-- LGPD: o trajeto fica 90 dias, para disputas, e depois é apagado.
create or replace function public.purge_old_tracks()
returns void language sql security definer set search_path=''
as $$ delete from public.ride_track_points where recorded_at < now()-interval '90 days' $$;

revoke all on function public.push_location(jsonb), public.clear_live_location(),
  public.clear_driver_position(), public.purge_old_tracks() from public, anon, authenticated;
grant execute on function public.push_location(jsonb) to authenticated;
grant execute on function public.push_location(jsonb), public.purge_old_tracks() to service_role;
