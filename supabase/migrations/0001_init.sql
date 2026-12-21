create extension if not exists pgcrypto;

create type public.app_role as enum ('passenger','driver','admin');
create type public.ride_status as enum ('requested','accepted','arrived','in_progress','completed','cancelled');

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text not null default '',
  email text,
  phone text,
  role public.app_role not null default 'passenger',
  driver_approved boolean not null default false,
  is_blocked boolean not null default false,
  created_at timestamptz not null default now()
);

create table public.drivers (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  vehicle_type text not null check (vehicle_type in ('moto','car')),
  vehicle_model text,
  plate text,
  document_storage_path text,
  approved boolean not null default false,
  is_online boolean not null default false,
  current_lat double precision,
  current_lng double precision,
  updated_at timestamptz not null default now()
);

create table public.platform_settings (
  id integer primary key default 1 check (id=1),
  moto_base numeric(10,2) not null default 4,
  car_base numeric(10,2) not null default 6,
  per_km numeric(10,2) not null default 2,
  commission_percent numeric(5,2) not null default 20 check(commission_percent between 0 and 100),
  updated_at timestamptz not null default now()
);
insert into public.platform_settings(id) values(1) on conflict do nothing;

create table public.rides (
  id uuid primary key default gen_random_uuid(),
  passenger_id uuid not null references public.profiles(id),
  driver_id uuid references public.profiles(id),
  origin_text text not null,
  destination_text text not null,
  pickup_lat double precision,
  pickup_lng double precision,
  destination_lat double precision,
  destination_lng double precision,
  category text not null check(category in ('moto','car')),
  payment_method text not null check(payment_method in ('pix','cash')),
  estimated_fare numeric(10,2) not null,
  final_fare numeric(10,2),
  status public.ride_status not null default 'requested',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index rides_status_created_idx on public.rides(status,created_at desc);
create index rides_passenger_idx on public.rides(passenger_id,created_at desc);
create index rides_driver_idx on public.rides(driver_id,created_at desc);

create table public.ride_events (
  id bigint generated always as identity primary key,
  ride_id uuid not null references public.rides(id) on delete cascade,
  actor_id uuid references public.profiles(id),
  event text not null,
  details jsonb not null default '{}',
  created_at timestamptz not null default now()
);

create table public.payment_records (
  id uuid primary key default gen_random_uuid(),
  ride_id uuid not null unique references public.rides(id),
  provider text,
  provider_payment_id text,
  method text not null,
  amount numeric(10,2) not null,
  status text not null default 'pending',
  created_at timestamptz not null default now()
);

create or replace function public.current_role()
returns public.app_role language sql stable security definer set search_path=public
as $$ select role from public.profiles where id=auth.uid() $$;

create or replace function public.is_admin()
returns boolean language sql stable security definer set search_path=public
as $$ select exists(select 1 from public.profiles where id=auth.uid() and role='admin' and not is_blocked) $$;

create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path=public
as $$
declare requested text;
begin
  requested := coalesce(new.raw_user_meta_data->>'requested_role','passenger');
  insert into public.profiles(id,full_name,email,role)
  values(new.id,coalesce(new.raw_user_meta_data->>'full_name',''),new.email,
    case when requested='driver' then 'driver'::public.app_role else 'passenger'::public.app_role end);
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users
for each row execute procedure public.handle_new_user();

alter table public.profiles enable row level security;
alter table public.drivers enable row level security;
alter table public.platform_settings enable row level security;
alter table public.rides enable row level security;
alter table public.ride_events enable row level security;
alter table public.payment_records enable row level security;

create policy "profiles read self or admin" on public.profiles for select using(id=auth.uid() or public.is_admin());
create policy "profiles update self limited" on public.profiles for update using(id=auth.uid() or public.is_admin()) with check(id=auth.uid() or public.is_admin());
create policy "drivers read self admin or online" on public.drivers for select using(user_id=auth.uid() or public.is_admin() or (approved and is_online));
create policy "driver create own" on public.drivers for insert with check(user_id=auth.uid() and public.current_role()='driver');
create policy "driver update own" on public.drivers for update using(user_id=auth.uid() or public.is_admin()) with check(user_id=auth.uid() or public.is_admin());
create policy "settings readable" on public.platform_settings for select using(true);
create policy "settings admin update" on public.platform_settings for update using(public.is_admin()) with check(public.is_admin());
create policy "passenger create ride" on public.rides for insert with check(passenger_id=auth.uid() and public.current_role()='passenger');
create policy "rides visible to parties admin or available drivers" on public.rides for select using(passenger_id=auth.uid() or driver_id=auth.uid() or public.is_admin() or (status='requested' and public.current_role()='driver'));
create policy "ride parties update" on public.rides for update using(passenger_id=auth.uid() or driver_id=auth.uid() or public.is_admin()) with check(passenger_id=auth.uid() or driver_id=auth.uid() or public.is_admin());
create policy "ride events parties" on public.ride_events for select using(exists(select 1 from public.rides r where r.id=ride_id and (r.passenger_id=auth.uid() or r.driver_id=auth.uid() or public.is_admin())));
create policy "ride event insert parties" on public.ride_events for insert with check(actor_id=auth.uid());
create policy "payments parties read" on public.payment_records for select using(public.is_admin() or exists(select 1 from public.rides r where r.id=ride_id and (r.passenger_id=auth.uid() or r.driver_id=auth.uid())));

-- Habilite Realtime no Dashboard do Supabase para rides e drivers.
-- Atribua role=admin manualmente; nunca permita que o próprio usuário escolha admin.
