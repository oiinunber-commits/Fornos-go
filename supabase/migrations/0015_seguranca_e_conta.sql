-- Acompanhar a corrida ao vivo, antecedentes do motorista e exclusão da conta.

-- 1. Link para a família acompanhar. O código é sorteado, longo, e só serve durante a corrida.
create table public.ride_shares(
  ride_id uuid primary key references public.rides(id) on delete cascade,
  token text not null unique default replace(gen_random_uuid()::text,'-','') || replace(gen_random_uuid()::text,'-',''),
  created_at timestamptz not null default now());
alter table public.ride_shares enable row level security;
revoke all on public.ride_shares from public, anon, authenticated;

create function public.share_ride(p_ride uuid) returns text language plpgsql security definer set search_path='' as $$
declare t text;
begin
  if not exists(select 1 from public.rides where id=p_ride and passenger_id=auth.uid() and status in ('accepted','arrived','in_progress')) then
    raise exception 'Só dá para compartilhar durante a corrida' using errcode='42501'; end if;
  insert into public.ride_shares(ride_id) values(p_ride) on conflict (ride_id) do nothing;
  select token into t from public.ride_shares where ride_id=p_ride;
  return t;
end $$;

-- quem tem o link vê o carro, a placa e o primeiro nome do motorista; nunca o telefone nem quem é o passageiro
create function public.shared_ride(p_token text)
returns table(status text, driver text, vehicle text, plate text, category text, destination text,
  destination_lat double precision, destination_lng double precision, lat double precision, lng double precision, recorded_at timestamptz)
language sql stable security definer set search_path='' as $$
  select r.status::text, split_part(trim(p.full_name),' ',1), d.vehicle_model, d.plate, r.category::text, split_part(r.destination_text,',',1),
    case when r.status<>'cancelled' then r.destination_lat end, case when r.status<>'cancelled' then r.destination_lng end,
    case when r.status in ('accepted','arrived','in_progress') then l.lat end,
    case when r.status in ('accepted','arrived','in_progress') then l.lng end, l.recorded_at
  from public.ride_shares s join public.rides r on r.id=s.ride_id
  join public.profiles p on p.id=r.driver_id left join public.drivers d on d.user_id=r.driver_id
  left join public.ride_live_location l on l.ride_id=r.id
  where length(p_token)=64 and s.token=p_token
    and (r.status in ('accepted','arrived','in_progress') or r.updated_at > now()-interval '30 minutes')
$$;

-- 2. Certidão de antecedentes do motorista
alter table public.drivers add column record_path text;
create function public.set_driver_record(p_path text) returns void language plpgsql security definer set search_path='' as $$
declare me public.profiles := public.require_active_user();
begin
  if p_path is null or split_part(p_path,'/',1)<>me.id::text
     or not exists(select 1 from storage.objects where bucket_id='driver-documents' and name=p_path) then
    raise exception 'Envie a certidão de antecedentes'; end if;
  update public.drivers set record_path=p_path, updated_at=now() where user_id=me.id;
  if not found then raise exception 'Envie seu cadastro de motorista primeiro'; end if;
end $$;

revoke all on function public.share_ride(uuid), public.shared_ride(text), public.set_driver_record(text) from public, anon;
grant execute on function public.share_ride(uuid), public.shared_ride(text), public.set_driver_record(text) to authenticated;
grant execute on function public.shared_ride(text) to anon;
