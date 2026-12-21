-- FORNOS GO: backend seguro.
-- Regra geral: o app nunca escreve direto em corridas, motoristas ou pagamentos.
-- Toda mudança passa por uma função que valida quem chama e o estado atual.
-- Ordem de travas (evita deadlock): drivers -> rides -> payment_records.

-- ---------------------------------------------------------------- colunas
alter table public.drivers
  add column application_status text not null default 'pending'
    check (application_status in ('pending','approved','rejected')),
  add column vehicle_document_path text,
  add column rejection_reason text,
  add column submitted_at timestamptz not null default now(),
  add column reviewed_at timestamptz,
  add column reviewed_by uuid references public.profiles(id);
update public.drivers set application_status='approved' where approved;
alter table public.drivers add constraint drivers_approval_consistent
  check (approved = (application_status='approved')),
  add constraint drivers_online_requires_approval check (approved or not is_online);

alter table public.platform_settings
  add column route_factor numeric(4,2) not null default 1.30 check (route_factor between 1 and 3),
  add column max_ride_km numeric(6,2) not null default 50 check (max_ride_km > 0),
  add column pix_required_before_start boolean not null default true,
  add constraint settings_rates_valid check (moto_base >= 0 and car_base >= 0 and per_km >= 0);

alter table public.rides
  add column distance_km numeric(8,2),
  add column platform_fee numeric(10,2),
  add column driver_net numeric(10,2),
  add column accepted_at timestamptz,
  add column completed_at timestamptz,
  add column cancelled_by uuid references public.profiles(id),
  add column cancel_reason text,
  add constraint rides_fare_valid check (estimated_fare > 0 and (final_fare is null or final_fare >= 0));

-- Garantias no próprio banco: uma corrida ativa por passageiro e por motorista.
create unique index rides_one_active_per_passenger on public.rides(passenger_id)
  where status in ('requested','accepted','arrived','in_progress');
create unique index rides_one_active_per_driver on public.rides(driver_id)
  where status in ('accepted','arrived','in_progress');

alter table public.payment_records drop constraint payment_records_ride_id_key;
alter table public.payment_records
  add column qr_code text,
  add column qr_code_base64 text,
  add column ticket_url text,
  add column expires_at timestamptz,
  add column paid_at timestamptz,
  add column refunded_at timestamptz,
  add column attempts integer not null default 0,
  add column next_attempt_at timestamptz not null default now(),
  add column last_error text,
  add column updated_at timestamptz not null default now(),
  add constraint payment_status_valid check (status in
    ('creating','pending','approved','rejected','cancelled','expired',
     'cancel_pending','refund_pending','refunded','charged_back')),
  add constraint payment_amount_valid check (amount > 0);
create unique index payment_one_open_per_ride on public.payment_records(ride_id)
  where status in ('creating','pending','approved');
create unique index payment_provider_id_unique on public.payment_records(provider,provider_payment_id)
  where provider_payment_id is not null;
create index payment_worker_idx on public.payment_records(next_attempt_at)
  where status in ('pending','cancel_pending','refund_pending');

create table public.admin_actions (
  id bigint generated always as identity primary key,
  admin_id uuid references public.profiles(id),
  action text not null,
  target_id uuid,
  details jsonb not null default '{}',
  created_at timestamptz not null default now()
);
alter table public.admin_actions enable row level security;

-- ------------------------------------------------ permissões de tabela
-- O Supabase concede tudo a anon/authenticated por padrão. Zera e libera o mínimo.
revoke all on public.profiles, public.drivers, public.platform_settings, public.rides,
  public.ride_events, public.payment_records, public.admin_actions from anon, authenticated;
grant select on public.profiles, public.drivers, public.platform_settings, public.rides,
  public.ride_events, public.payment_records, public.admin_actions to authenticated;
grant update (full_name, phone) on public.profiles to authenticated;
grant update (moto_base, car_base, per_km, commission_percent, route_factor, max_ride_km,
  pix_required_before_start) on public.platform_settings to authenticated;
grant all on public.profiles, public.drivers, public.platform_settings, public.rides,
  public.ride_events, public.payment_records, public.admin_actions to service_role;

drop policy "profiles update self limited" on public.profiles;
create policy "profiles update self" on public.profiles for update to authenticated
  using (id=auth.uid() and not is_blocked) with check (id=auth.uid());

drop policy "drivers read self admin or online" on public.drivers;
drop policy "driver create own" on public.drivers;
drop policy "driver update own" on public.drivers;
create policy "drivers read self or admin" on public.drivers for select to authenticated
  using (user_id=auth.uid() or public.is_admin());

drop policy "passenger create ride" on public.rides;
drop policy "ride parties update" on public.rides;
drop policy "rides visible to parties admin or available drivers" on public.rides;
create policy "rides read parties or admin" on public.rides for select to authenticated
  using (passenger_id=auth.uid() or driver_id=auth.uid() or public.is_admin());

drop policy "ride event insert parties" on public.ride_events;

-- O QR Code e o status do pagamento são do passageiro. O motorista usa ride_contact().
drop policy "payments parties read" on public.payment_records;
create policy "payments read passenger or admin" on public.payment_records for select to authenticated
  using (public.is_admin() or exists(
    select 1 from public.rides r where r.id=ride_id and r.passenger_id=auth.uid()));

create policy "admin actions read" on public.admin_actions for select to authenticated
  using (public.is_admin());

-- ---------------------------------------------------- auxiliares internos
create or replace function public.require_active_user()
returns public.profiles language plpgsql stable security definer set search_path=''
as $$
declare p public.profiles;
begin
  select * into p from public.profiles where id=auth.uid();
  if not found then raise exception 'Faça login para continuar' using errcode='42501'; end if;
  if p.is_blocked then raise exception 'Conta bloqueada. Fale com o suporte' using errcode='42501'; end if;
  return p;
end $$;

create or replace function public.require_admin()
returns uuid language plpgsql stable security definer set search_path=''
as $$
begin
  if not public.is_admin() then
    raise exception 'Apenas administradores' using errcode='42501';
  end if;
  return auth.uid();
end $$;

create or replace function public.straight_km(lat1 double precision, lng1 double precision,
  lat2 double precision, lng2 double precision)
returns double precision language sql immutable set search_path=''
as $$ select 12742 * asin(least(1, sqrt(
  power(sin(radians(lat2-lat1)/2),2) +
  cos(radians(lat1))*cos(radians(lat2))*power(sin(radians(lng2-lng1)/2),2)))) $$;

create or replace function public.compute_fare(p_category text,
  p_lat1 double precision, p_lng1 double precision,
  p_lat2 double precision, p_lng2 double precision,
  out distance_km numeric, out fare numeric)
language plpgsql stable security definer set search_path=''
as $$
declare s public.platform_settings;
begin
  if p_category is null or p_category not in ('moto','car') then
    raise exception 'Categoria inválida'; end if;
  if p_lat1 is null or p_lng1 is null or p_lat2 is null or p_lng2 is null
     or not (p_lat1 between -90 and 90 and p_lat2 between -90 and 90
             and p_lng1 between -180 and 180 and p_lng2 between -180 and 180) then
    raise exception 'Origem ou destino sem localização válida'; end if;
  select * into strict s from public.platform_settings where id=1;
  distance_km := round((public.straight_km(p_lat1,p_lng1,p_lat2,p_lng2)*s.route_factor)::numeric,2);
  if distance_km < 0.05 then raise exception 'Origem e destino são o mesmo lugar'; end if;
  if distance_km > s.max_ride_km then
    raise exception 'Destino fora da área atendida (máximo % km)', s.max_ride_km; end if;
  fare := round((case p_category when 'moto' then s.moto_base else s.car_base end)
                + s.per_km*distance_km, 2);
end $$;

create or replace function public.log_ride_status()
returns trigger language plpgsql security definer set search_path=''
as $$
begin
  if tg_op='INSERT' or new.status is distinct from old.status then
    insert into public.ride_events(ride_id,actor_id,event,details)
    values(new.id, auth.uid(), new.status::text,
      jsonb_strip_nulls(jsonb_build_object('driver_id',new.driver_id,'reason',new.cancel_reason)));
  end if;
  return null;
end $$;
create trigger rides_audit after insert or update on public.rides
  for each row execute function public.log_ride_status();

create or replace function public.log_settings_change()
returns trigger language plpgsql security definer set search_path=''
as $$
begin
  new.updated_at := now();
  insert into public.admin_actions(admin_id,action,details) values(auth.uid(),'settings_changed',
    jsonb_build_object('before',to_jsonb(old),'after',to_jsonb(new)));
  return new;
end $$;
create trigger settings_audit before update on public.platform_settings
  for each row execute function public.log_settings_change();

-- Mesmo gatilho da 0001, agora guardando o telefone. Admin nunca vem do cadastro.
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path=''
as $$
begin
  insert into public.profiles(id,full_name,email,phone,role)
  values(new.id, left(coalesce(new.raw_user_meta_data->>'full_name',''),120), new.email,
    nullif(left(regexp_replace(coalesce(new.raw_user_meta_data->>'phone',''),'[^0-9+]','','g'),20),''),
    case when new.raw_user_meta_data->>'requested_role'='driver' then 'driver'::public.app_role
         else 'passenger'::public.app_role end);
  return new;
end $$;

-- ----------------------------------------------- cadastro de motoristas
create or replace function public.submit_driver_application(p_vehicle_type text,
  p_vehicle_model text, p_plate text, p_license_path text, p_vehicle_document_path text)
returns void language plpgsql security definer set search_path=''
as $$
declare me public.profiles := public.require_active_user();
        plate_clean text := upper(regexp_replace(coalesce(p_plate,''),'[^A-Za-z0-9]','','g'));
begin
  if me.role <> 'driver' then raise exception 'Conta não é de motorista' using errcode='42501'; end if;
  if p_vehicle_type is null or p_vehicle_type not in ('moto','car') then
    raise exception 'Tipo de veículo inválido'; end if;
  if length(trim(coalesce(p_vehicle_model,''))) < 2 then raise exception 'Informe o modelo do veículo'; end if;
  if plate_clean !~ '^[A-Z]{3}[0-9][A-Z0-9][0-9]{2}$' then raise exception 'Placa inválida'; end if;
  -- os dois arquivos precisam existir e estar na pasta do próprio motorista
  if p_license_path is null or p_vehicle_document_path is null or p_license_path=p_vehicle_document_path
     or (select count(*) from storage.objects where bucket_id='driver-documents'
         and name in (p_license_path,p_vehicle_document_path)
         and split_part(name,'/',1)=me.id::text) <> 2 then
    raise exception 'Envie a CNH e o documento do veículo'; end if;

  perform 1 from public.drivers where user_id=me.id for update;
  if exists(select 1 from public.rides where driver_id=me.id
            and status in ('accepted','arrived','in_progress')) then
    raise exception 'Finalize a corrida atual antes de alterar o cadastro'; end if;

  insert into public.drivers as d(user_id,vehicle_type,vehicle_model,plate,document_storage_path,vehicle_document_path)
  values(me.id,p_vehicle_type,trim(p_vehicle_model),plate_clean,p_license_path,p_vehicle_document_path)
  on conflict (user_id) do update set
    vehicle_type=excluded.vehicle_type, vehicle_model=excluded.vehicle_model, plate=excluded.plate,
    document_storage_path=excluded.document_storage_path,
    vehicle_document_path=excluded.vehicle_document_path,
    approved=false, application_status='pending', is_online=false, rejection_reason=null,
    submitted_at=now(), reviewed_at=null, reviewed_by=null, updated_at=now();
  update public.profiles set driver_approved=false where id=me.id;
end $$;

-- p_submitted_at é a versão que o administrador viu: impede aprovar um cadastro
-- que o motorista trocou enquanto a tela estava aberta.
create or replace function public.admin_review_driver(p_driver uuid, p_approve boolean,
  p_submitted_at timestamptz, p_reason text default null)
returns void language plpgsql security definer set search_path=''
as $$
declare adm uuid := public.require_admin(); d public.drivers;
begin
  if p_approve is null then raise exception 'Decisão obrigatória'; end if;
  select * into d from public.drivers where user_id=p_driver for update;
  if not found then raise exception 'Motorista não encontrado'; end if;
  if d.submitted_at is distinct from p_submitted_at then
    raise exception 'O motorista reenviou o cadastro. Atualize a página e revise de novo'; end if;
  if p_approve and (d.document_storage_path is null or d.vehicle_document_path is null or d.plate is null) then
    raise exception 'Cadastro sem documentos'; end if;
  if not p_approve and length(trim(coalesce(p_reason,''))) < 3 then
    raise exception 'Informe o motivo da reprovação'; end if;
  update public.drivers set approved=p_approve,
    application_status=case when p_approve then 'approved' else 'rejected' end,
    is_online=case when p_approve then is_online else false end,
    rejection_reason=case when p_approve then null else trim(p_reason) end,
    reviewed_at=now(), reviewed_by=adm, updated_at=now() where user_id=p_driver;
  update public.profiles set driver_approved=p_approve where id=p_driver;
  insert into public.admin_actions(admin_id,action,target_id,details)
  values(adm, case when p_approve then 'driver_approved' else 'driver_rejected' end, p_driver,
    jsonb_strip_nulls(jsonb_build_object('reason',p_reason,'plate',d.plate)));
end $$;

create or replace function public.admin_set_blocked(p_user uuid, p_blocked boolean, p_reason text)
returns void language plpgsql security definer set search_path=''
as $$
declare adm uuid := public.require_admin();
begin
  if p_user=adm then raise exception 'Você não pode bloquear a própria conta'; end if;
  if p_blocked is null then raise exception 'Decisão obrigatória'; end if;
  perform 1 from public.drivers where user_id=p_user for update;
  update public.profiles set is_blocked=p_blocked where id=p_user;
  if not found then raise exception 'Usuário não encontrado'; end if;
  if p_blocked then update public.drivers set is_online=false where user_id=p_user; end if;
  insert into public.admin_actions(admin_id,action,target_id,details)
  values(adm, case when p_blocked then 'user_blocked' else 'user_unblocked' end, p_user,
    jsonb_build_object('reason',p_reason));
end $$;

create or replace function public.set_driver_online(p_online boolean)
returns boolean language plpgsql security definer set search_path=''
as $$
declare me public.profiles := public.require_active_user(); d public.drivers;
begin
  select * into d from public.drivers where user_id=me.id for update;
  if not found or not d.approved then
    raise exception 'Seu cadastro ainda não foi aprovado' using errcode='42501'; end if;
  update public.drivers set is_online=coalesce(p_online,false), updated_at=now() where user_id=me.id;
  return coalesce(p_online,false);
end $$;

-- ------------------------------------------------------------- corridas
create or replace function public.quote_ride(p_category text,
  p_pickup_lat double precision, p_pickup_lng double precision,
  p_dest_lat double precision, p_dest_lng double precision)
returns table(distance_km numeric, fare numeric)
language plpgsql stable security definer set search_path=''
as $$
begin
  perform public.require_active_user();
  return query select f.distance_km, f.fare
    from public.compute_fare(p_category,p_pickup_lat,p_pickup_lng,p_dest_lat,p_dest_lng) f;
end $$;

-- p_expected_fare: valor mostrado ao passageiro. Se a tarifa mudou, pede nova confirmação.
create or replace function public.request_ride(p_origin_text text, p_destination_text text,
  p_category text, p_payment_method text,
  p_pickup_lat double precision, p_pickup_lng double precision,
  p_dest_lat double precision, p_dest_lng double precision, p_expected_fare numeric)
returns public.rides language plpgsql security definer set search_path=''
as $$
declare me public.profiles := public.require_active_user(); f record; r public.rides;
begin
  if me.role <> 'passenger' then raise exception 'Conta não é de passageiro' using errcode='42501'; end if;
  if p_payment_method is null or p_payment_method not in ('pix','cash') then
    raise exception 'Forma de pagamento inválida'; end if;
  if length(trim(coalesce(p_origin_text,''))) not between 2 and 300
     or length(trim(coalesce(p_destination_text,''))) not between 2 and 300 then
    raise exception 'Informe origem e destino'; end if;
  if (select count(*) from public.rides where passenger_id=me.id
      and created_at > now()-interval '10 minutes') >= 6 then
    raise exception 'Muitas solicitações seguidas. Aguarde alguns minutos'; end if;
  select * into f from public.compute_fare(p_category,p_pickup_lat,p_pickup_lng,p_dest_lat,p_dest_lng);
  if p_expected_fare is distinct from f.fare then
    raise exception 'O valor da corrida mudou. Calcule novamente'; end if;
  begin
    insert into public.rides(passenger_id,origin_text,destination_text,category,payment_method,
      pickup_lat,pickup_lng,destination_lat,destination_lng,distance_km,estimated_fare)
    values(me.id,trim(p_origin_text),trim(p_destination_text),p_category,p_payment_method,
      p_pickup_lat,p_pickup_lng,p_dest_lat,p_dest_lng,f.distance_km,f.fare) returning * into r;
  exception when unique_violation then
    raise exception 'Você já tem uma corrida em andamento';
  end;
  return r;
end $$;

create or replace function public.available_rides(p_lat double precision default null, p_lng double precision default null)
returns table(id uuid, origin_text text, destination_text text, category text, payment_method text,
  distance_km numeric, estimated_fare numeric, km_to_pickup numeric, created_at timestamptz)
language plpgsql stable security definer set search_path=''
as $$
declare me public.profiles := public.require_active_user(); d public.drivers;
begin
  select * into d from public.drivers where user_id=me.id;
  if not found or not d.approved or not d.is_online then return; end if;
  return query
    select r.id,r.origin_text,r.destination_text,r.category,r.payment_method,r.distance_km,r.estimated_fare,
      round(public.straight_km(p_lat,p_lng,r.pickup_lat,r.pickup_lng)::numeric,1), r.created_at
    from public.rides r
    where r.status='requested' and r.category=d.vehicle_type
      and r.created_at > now()-interval '20 minutes'
    order by public.straight_km(p_lat,p_lng,r.pickup_lat,r.pickup_lng) nulls last, r.created_at
    limit 20;
end $$;

create or replace function public.accept_ride(p_ride uuid)
returns public.rides language plpgsql security definer set search_path=''
as $$
declare d public.drivers; r public.rides;
begin
  -- 1) trava o motorista: dois toques, ou dois aparelhos, entram em fila
  select * into d from public.drivers where user_id=auth.uid() for update;
  perform public.require_active_user();
  if d.user_id is null or not d.approved then
    raise exception 'Seu cadastro ainda não foi aprovado' using errcode='42501'; end if;
  -- 2) trava a corrida: motoristas concorrentes entram em fila
  select * into r from public.rides where id=p_ride for update;
  if not found then raise exception 'Corrida não encontrada'; end if;
  -- repetição após queda de rede: quem já ganhou recebe a mesma resposta
  if r.driver_id=d.user_id and r.status in ('accepted','arrived','in_progress') then return r; end if;
  if r.status <> 'requested' then raise exception 'Esta corrida não está mais disponível'; end if;
  if not d.is_online then raise exception 'Fique online para aceitar corridas'; end if;
  if r.created_at <= now()-interval '20 minutes' then raise exception 'Esta corrida expirou'; end if;
  if r.category <> d.vehicle_type then raise exception 'Corrida de outra categoria'; end if;
  if exists(select 1 from public.rides where driver_id=d.user_id
            and status in ('accepted','arrived','in_progress')) then
    raise exception 'Você já tem uma corrida em andamento'; end if;
  update public.rides set driver_id=d.user_id, status='accepted', accepted_at=now(), updated_at=now()
    where id=p_ride returning * into r;
  return r;
end $$;

create or replace function public.advance_ride(p_ride uuid, p_to public.ride_status)
returns public.rides language plpgsql security definer set search_path=''
as $$
declare r public.rides; s public.platform_settings; paid boolean;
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
    paid := exists(select 1 from public.payment_records where ride_id=r.id and status='approved');
    if not paid and p_to='in_progress' and s.pix_required_before_start then
      raise exception 'Aguardando o pagamento Pix do passageiro'; end if;
    if not paid and p_to='completed' then
      raise exception 'O pagamento Pix ainda não foi confirmado'; end if;
  end if;
  update public.rides set status=p_to, updated_at=now(),
    completed_at=case when p_to='completed' then now() end,
    final_fare=case when p_to='completed' then estimated_fare end,
    platform_fee=case when p_to='completed' then round(estimated_fare*s.commission_percent/100,2) end,
    driver_net=case when p_to='completed' then estimated_fare-round(estimated_fare*s.commission_percent/100,2) end
    where id=p_ride returning * into r;
  if p_to='completed' and r.payment_method='cash' then
    insert into public.payment_records(ride_id,provider,method,amount,status,paid_at)
    values(r.id,'cash','cash',r.final_fare,'approved',now());
  end if;
  return r;
end $$;

create or replace function public.cancel_ride(p_ride uuid, p_reason text default null)
returns public.rides language plpgsql security definer set search_path=''
as $$
declare me uuid := auth.uid(); r public.rides; adm boolean := public.is_admin();
begin
  -- usuário bloqueado ainda pode encerrar a própria corrida
  select * into r from public.rides where id=p_ride for update;
  if me is null or not found or not (adm or r.passenger_id=me or r.driver_id is not distinct from me) then
    raise exception 'Corrida não encontrada' using errcode='42501'; end if;
  if r.status='cancelled' then return r; end if;
  if r.status='completed' or (r.status='in_progress' and not adm) then
    raise exception 'Esta corrida não pode mais ser cancelada'; end if;
  update public.rides set status='cancelled', cancelled_by=me, cancel_reason=left(trim(p_reason),300),
    updated_at=now() where id=p_ride returning * into r;
  -- o pix-worker conclui no provedor: devolve o que foi pago e cancela o que está aberto
  update public.payment_records set updated_at=now(), next_attempt_at=now(), attempts=0,
    status=case when status='approved' then 'refund_pending' else 'cancel_pending' end
    where ride_id=p_ride and method='pix' and status in ('creating','pending','approved');
  if adm then insert into public.admin_actions(admin_id,action,target_id,details)
    values(me,'ride_cancelled',p_ride,jsonb_build_object('reason',p_reason)); end if;
  return r;
end $$;

-- Dados do outro lado da corrida, somente enquanto ela está ativa.
create or replace function public.ride_contact(p_ride uuid)
returns table(name text, phone text, vehicle_model text, plate text, pickup_lat double precision,
  pickup_lng double precision, destination_lat double precision, destination_lng double precision, pix_paid boolean)
language sql stable security definer set search_path=''
as $$
  select p.full_name, p.phone, d.vehicle_model, d.plate,
    r.pickup_lat, r.pickup_lng, r.destination_lat, r.destination_lng,
    exists(select 1 from public.payment_records x where x.ride_id=r.id and x.method='pix' and x.status='approved')
  from public.rides r
  join public.profiles p on p.id = case when r.passenger_id=auth.uid() then r.driver_id else r.passenger_id end
  left join public.drivers d on d.user_id=p.id
  where r.id=p_ride and r.status in ('accepted','arrived','in_progress')
    and (r.passenger_id=auth.uid() or r.driver_id=auth.uid())
$$;

create or replace function public.expire_stale_rides()
returns integer language plpgsql security definer set search_path=''
as $$
declare n integer;
begin
  update public.rides set status='cancelled', cancel_reason='Nenhum motorista disponível', updated_at=now()
    where status='requested' and created_at <= now()-interval '20 minutes';
  get diagnostics n = row_count;
  return n;
end $$;

-- ------------------------------------------------------------------ Pix
-- Chamadas apenas pelas Edge Functions, com service_role.
create or replace function public.pix_prepare(p_ride uuid, p_user uuid)
returns public.payment_records language plpgsql security definer set search_path=''
as $$
declare r public.rides; x public.payment_records;
begin
  select * into r from public.rides where id=p_ride for update;
  if not found or r.passenger_id <> p_user
     or exists(select 1 from public.profiles where id=p_user and is_blocked) then
    raise exception 'Corrida não encontrada' using errcode='42501'; end if;
  if r.payment_method <> 'pix' then raise exception 'Esta corrida não é paga com Pix'; end if;
  if r.status not in ('accepted','arrived','in_progress') then
    raise exception 'O Pix é liberado quando um motorista aceita a corrida'; end if;
  select * into x from public.payment_records where ride_id=p_ride
    and status in ('creating','pending','approved') for update;
  if found then
    if x.status='approved' or (x.status='pending' and x.expires_at > now()+interval '1 minute')
       or (x.status='creating' and x.created_at > now()-interval '4 minutes') then return x; end if;
    -- o worker confirma no provedor que a cobrança antiga morreu
    update public.payment_records set status='cancel_pending', next_attempt_at=now(), attempts=0,
      updated_at=now() where id=x.id;
  end if;
  -- mínimo do Mercado Pago é 30 min; a folga cobre novas tentativas de criação
  insert into public.payment_records(ride_id,provider,method,amount,status,expires_at)
  values(p_ride,'mercadopago','pix',r.estimated_fare,'creating',
    date_trunc('second',now())+interval '36 minutes') returning * into x;
  return x;
end $$;

create or replace function public.pix_attach(p_payment uuid, p_provider_id text, p_qr text,
  p_qr_base64 text, p_ticket_url text)
returns public.payment_records language plpgsql security definer set search_path=''
as $$
declare x public.payment_records;
begin
  update public.payment_records set provider_payment_id=coalesce(provider_payment_id,p_provider_id),
    qr_code=p_qr, qr_code_base64=p_qr_base64, ticket_url=p_ticket_url,
    status=case when status='creating' then 'pending' else status end,
    next_attempt_at=case when status='creating' then now()+interval '1 minute' else now() end,
    updated_at=now()
    where id=p_payment returning * into x;
  return x;
end $$;

create or replace function public.pix_fail(p_payment uuid, p_error text, p_final boolean default false)
returns void language sql security definer set search_path=''
as $$ update public.payment_records set last_error=left(p_error,500), updated_at=now(),
  status=case when p_final and status='creating' then 'rejected' else status end where id=p_payment $$;

-- Aplica o status lido na API do provedor. Pode repetir e chegar fora de ordem.
create or replace function public.pix_apply(p_payment uuid, p_provider_id text, p_status text, p_amount numeric)
returns text language plpgsql security definer set search_path=''
as $$
declare x public.payment_records; r public.rides; new_status text; rid uuid;
begin
  select ride_id into rid from public.payment_records where id=p_payment;
  if rid is null then return 'unknown_payment'; end if;
  select * into r from public.rides where id=rid for update;
  select * into x from public.payment_records where id=p_payment for update;
  if x.method <> 'pix' or (x.provider_payment_id is not null and x.provider_payment_id <> p_provider_id) then
    return 'provider_mismatch'; end if;
  if p_amount is distinct from x.amount then
    update public.payment_records set last_error='Valor divergente no provedor: '||coalesce(p_amount::text,'nulo'),
      updated_at=now() where id=x.id;
    return 'amount_mismatch';
  end if;

  if p_status='approved' then
    if x.status in ('approved','refund_pending','refunded','charged_back') then new_status := x.status;
    elsif r.status='cancelled' or exists(select 1 from public.payment_records
        where ride_id=rid and id<>x.id and status='approved') then
      new_status := 'refund_pending';   -- pagou tarde demais ou em dobro: devolve
    else
      -- cobrança antiga paga depois de gerar outra: encerra a outra
      update public.payment_records set status='cancel_pending', next_attempt_at=now(), attempts=0, updated_at=now()
        where ride_id=rid and id<>x.id and status in ('creating','pending');
      new_status := 'approved';
    end if;
  elsif p_status='refunded' then new_status := 'refunded';
  elsif p_status='charged_back' then new_status := 'charged_back';
  elsif p_status in ('cancelled','rejected') and x.status in ('creating','pending','cancel_pending') then
    new_status := p_status;
  else new_status := x.status;
  end if;

  update public.payment_records set provider_payment_id=p_provider_id, status=new_status,
    paid_at=case when p_status='approved' then coalesce(paid_at,now()) else paid_at end,
    refunded_at=case when new_status='refunded' then coalesce(refunded_at,now()) else refunded_at end,
    attempts=case when new_status<>x.status then 0 else attempts end,
    next_attempt_at=case when new_status<>x.status then now() else next_attempt_at end,
    last_error=null, updated_at=now() where id=x.id;
  if new_status <> x.status then
    insert into public.ride_events(ride_id,event,details)
    values(rid,'payment_'||new_status,jsonb_build_object('payment_id',x.id,'amount',x.amount));
  end if;
  return new_status;
end $$;

-- Reserva pagamentos para o worker, com intervalo crescente. Dois workers não pegam o mesmo.
create or replace function public.pix_claim_work(p_limit integer default 20)
returns setof public.payment_records language plpgsql security definer set search_path=''
as $$
begin
  -- cobrança que nunca chegou ao provedor: ninguém recebeu QR Code dela
  update public.payment_records set status='cancelled', updated_at=now()
    where status in ('cancel_pending','creating') and provider_payment_id is null
      and created_at < now()-interval '15 minutes';
  return query
  update public.payment_records p set attempts=p.attempts+1,
    next_attempt_at=now()+case
      when p.status='pending' and p.expires_at > now() then interval '1 minute'  -- caso o webhook se perca
      else least(interval '1 hour', interval '1 minute'*power(2,least(p.attempts,6))) end
  where p.id in (
    select q.id from public.payment_records q
    where q.status in ('pending','cancel_pending','refund_pending') and q.method='pix'
      and q.provider_payment_id is not null and q.next_attempt_at<=now()
    order by q.next_attempt_at limit least(greatest(p_limit,1),50) for update skip locked)
  returning p.*;
end $$;

create or replace function public.admin_refund_payment(p_payment uuid, p_reason text)
returns void language plpgsql security definer set search_path=''
as $$
declare adm uuid := public.require_admin(); rid uuid;
begin
  if length(trim(coalesce(p_reason,''))) < 3 then raise exception 'Informe o motivo do estorno'; end if;
  select ride_id into rid from public.payment_records where id=p_payment;
  perform 1 from public.rides where id=rid for update;
  if exists(select 1 from public.rides where id=rid and status not in ('completed','cancelled')) then
    raise exception 'Cancele a corrida para estornar'; end if;
  update public.payment_records set status='refund_pending', next_attempt_at=now(), attempts=0, updated_at=now()
    where id=p_payment and method='pix' and status='approved';
  if not found then raise exception 'Somente Pix aprovado pode ser estornado'; end if;
  insert into public.admin_actions(admin_id,action,target_id,details)
  values(adm,'refund_requested',p_payment,jsonb_build_object('reason',p_reason));
end $$;

-- ------------------------------------------------ quem pode chamar o quê
do $$
declare f record;
begin
  for f in select p.oid::regprocedure as sig, p.proname from pg_proc p
           where p.pronamespace='public'::regnamespace and p.proname in (
    'current_role','is_admin','handle_new_user','require_active_user','require_admin','straight_km','compute_fare',
    'log_ride_status','log_settings_change','submit_driver_application','admin_review_driver','admin_set_blocked',
    'set_driver_online','quote_ride','request_ride','available_rides','accept_ride','advance_ride','cancel_ride',
    'ride_contact','expire_stale_rides','pix_prepare','pix_attach','pix_fail','pix_apply','pix_claim_work',
    'admin_refund_payment')
  loop
    execute format('revoke all on function %s from public, anon, authenticated', f.sig);
    execute format('grant execute on function %s to service_role', f.sig);
    if f.proname in ('current_role','is_admin','submit_driver_application','admin_review_driver','admin_set_blocked',
      'set_driver_online','quote_ride','request_ride','available_rides','accept_ride','advance_ride','cancel_ride',
      'ride_contact','admin_refund_payment') then
      execute format('grant execute on function %s to authenticated', f.sig);
    end if;
  end loop;
end $$;

-- ------------------------------------------- documentos (bucket privado)
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('driver-documents','driver-documents',false,10485760,
  array['image/jpeg','image/png','application/pdf'])
on conflict (id) do update set public=false, file_size_limit=excluded.file_size_limit,
  allowed_mime_types=excluded.allowed_mime_types;
-- Sem update/delete: documento enviado não é trocado depois da análise.
create policy "driver uploads own documents" on storage.objects for insert to authenticated
  with check (bucket_id='driver-documents' and (storage.foldername(name))[1]=auth.uid()::text
    and public.current_role()='driver');
create policy "driver or admin reads documents" on storage.objects for select to authenticated
  using (bucket_id='driver-documents'
    and ((storage.foldername(name))[1]=auth.uid()::text or public.is_admin()));

-- --------------------------------------------------------------- realtime
do $$ begin
  if exists(select 1 from pg_publication where pubname='supabase_realtime') then
    alter publication supabase_realtime add table public.rides, public.payment_records;
  end if;
end $$;
