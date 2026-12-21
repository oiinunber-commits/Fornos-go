-- Divisão automática no Mercado Pago: a corrida em Pix é cobrada na conta do
-- motorista e a comissão vem separada para a plataforma. Quem não conectou a
-- conta continua no caminho antigo (saldo na carteira e saque manual).
create table public.mp_sellers (
  mp_user_id text primary key,
  driver_id uuid not null references public.profiles(id),
  access_token text not null,   -- cifrados pela Edge Function; o banco não tem a chave
  refresh_token text not null,
  expires_at timestamptz not null,
  active boolean not null default true,
  problem text,
  connected_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index mp_seller_one_active on public.mp_sellers(driver_id) where active;
create table public.mp_oauth_states (
  state text primary key,
  driver_id uuid not null references public.profiles(id),
  expires_at timestamptz not null default now()+interval '15 minutes'
);
alter table public.mp_sellers enable row level security;
alter table public.mp_oauth_states enable row level security;
revoke all on public.mp_sellers, public.mp_oauth_states from anon, authenticated;
grant all on public.mp_sellers, public.mp_oauth_states to service_role;

alter table public.payment_records
  add column mp_seller text references public.mp_sellers(mp_user_id),
  add column application_fee numeric(10,2),
  add constraint payment_split check ((mp_seller is null) = (application_fee is null));

create function public.mp_connect_begin(p_user uuid, p_state text)
returns void language plpgsql security definer set search_path=''
as $$
begin
  if length(coalesce(p_state,'')) < 32 then raise exception 'Estado inválido'; end if;
  if not exists(select 1 from public.drivers d join public.profiles p on p.id=d.user_id
                where d.user_id=p_user and p.role='driver' and not p.is_blocked) then
    raise exception 'Envie seu cadastro de motorista primeiro' using errcode='42501'; end if;
  delete from public.mp_oauth_states where expires_at < now() or driver_id=p_user;
  insert into public.mp_oauth_states(state,driver_id) values(p_state,p_user);
end $$;

-- Cada pedido de conexão vale uma vez só.
create function public.mp_connect_claim(p_state text)
returns uuid language sql security definer set search_path=''
as $$ delete from public.mp_oauth_states where state=p_state and expires_at > now() returning driver_id $$;

create function public.mp_connect_save(p_driver uuid, p_mp_user text, p_access text, p_refresh text, p_expires timestamptz)
returns void language plpgsql security definer set search_path=''
as $$
begin
  perform 1 from public.drivers where user_id=p_driver for update;
  if not found then raise exception 'Motorista não encontrado'; end if;
  if exists(select 1 from public.mp_sellers where mp_user_id=p_mp_user and driver_id<>p_driver) then
    raise exception 'Esta conta do Mercado Pago já está ligada a outro motorista'; end if;
  update public.mp_sellers set active=false, updated_at=now() where driver_id=p_driver and active and mp_user_id<>p_mp_user;
  insert into public.mp_sellers(mp_user_id,driver_id,access_token,refresh_token,expires_at)
  values(p_mp_user,p_driver,p_access,p_refresh,p_expires)
  on conflict (mp_user_id) do update set access_token=excluded.access_token, refresh_token=excluded.refresh_token,
    expires_at=excluded.expires_at, active=true, problem=null, connected_at=now(), updated_at=now()
    where public.mp_sellers.driver_id=p_driver;
  if not found then raise exception 'Esta conta do Mercado Pago já está ligada a outro motorista'; end if;
end $$;

create function public.mp_seller_get(p_mp_user text)
returns public.mp_sellers language sql stable security definer set search_path=''
as $$ select * from public.mp_sellers where mp_user_id=p_mp_user $$;

create function public.mp_seller_refresh(p_mp_user text, p_access text, p_refresh text, p_expires timestamptz)
returns void language sql security definer set search_path=''
as $$ update public.mp_sellers set access_token=p_access, refresh_token=p_refresh, expires_at=p_expires, updated_at=now()
  where mp_user_id=p_mp_user $$;

create function public.mp_seller_problem(p_mp_user text, p_problem text)
returns void language sql security definer set search_path=''
as $$ update public.mp_sellers set problem=p_problem, updated_at=now()
  where mp_user_id=p_mp_user and problem is distinct from p_problem $$;

-- De qual conta é esta cobrança. Nulo = da plataforma.
create function public.mp_payment_seller(p_provider_id text)
returns text language sql stable security definer set search_path=''
as $$ select mp_seller from public.payment_records where provider_payment_id=p_provider_id limit 1 $$;

create function public.my_mp_account()
returns table(connected boolean, problem text)
language sql stable security definer set search_path=''
as $$ select m.mp_user_id is not null, m.problem from (select 1) x
  left join public.mp_sellers m on m.driver_id=auth.uid() and m.active $$;

-- Os tokens ficam guardados: um estorno futuro ainda precisa deles.
create function public.mp_disconnect()
returns void language sql security definer set search_path=''
as $$ update public.mp_sellers set active=false, updated_at=now() where driver_id=auth.uid() and active $$;

drop function public.pix_prepare(uuid, uuid);
create function public.pix_prepare(p_ride uuid, p_user uuid, p_split boolean default true)
returns public.payment_records language plpgsql security definer set search_path=''
as $$
declare r public.rides; x public.payment_records; seller text; fee numeric;
begin
  select * into r from public.rides where id=p_ride for update;
  if not found or r.passenger_id <> p_user
     or exists(select 1 from public.profiles where id=p_user and is_blocked) then
    raise exception 'Corrida não encontrada' using errcode='42501'; end if;
  if r.payment_method <> 'pix' then raise exception 'Esta corrida não é paga com Pix'; end if;
  if r.status not in ('arrived','in_progress') then
    raise exception 'O Pix é liberado quando o motorista chega'; end if;
  select * into x from public.payment_records where ride_id=p_ride
    and status in ('creating','pending','approved') for update;
  if found then
    if x.status='approved' or (x.status='pending' and x.expires_at > now()+interval '1 minute')
       or (x.status='creating' and x.created_at > now()-interval '4 minutes') then return x; end if;
    -- o worker confirma no provedor que a cobrança antiga morreu
    update public.payment_records set status='cancel_pending', next_attempt_at=now(), attempts=0,
      updated_at=now() where id=x.id;
  end if;
  if p_split then
    select mp_user_id into seller from public.mp_sellers where driver_id=r.driver_id and active;
    if seller is not null then
      select round(r.estimated_fare*s.commission_percent/100,2) into strict fee from public.platform_settings s where s.id=1; end if;
  end if;
  -- mínimo do Mercado Pago é 30 min; a folga cobre novas tentativas de criação
  insert into public.payment_records(ride_id,provider,method,amount,status,expires_at,mp_seller,application_fee)
  values(p_ride,'mercadopago','pix',r.estimated_fare,'creating',
    date_trunc('second',now())+interval '36 minutes',seller,fee) returning * into x;
  return x;
end $$;

create or replace function public.settle_ride()
returns trigger language plpgsql security definer set search_path=''
as $$
begin
  if new.status='completed' and old.status is distinct from new.status then
    if new.payment_method='cash' and new.platform_fee > 0 then
      insert into public.wallet_entries(driver_id,kind,amount,ride_id) values(new.driver_id,'ride_fee',-new.platform_fee,new.id) on conflict do nothing;
    elsif new.payment_method='pix' and new.driver_net > 0
      -- com divisão, o motorista já recebeu direto na conta dele
      and not exists(select 1 from public.payment_records p where p.ride_id=new.id
        and p.mp_seller is not null and p.status in ('creating','pending','approved')) then
      insert into public.wallet_entries(driver_id,kind,amount,ride_id) values(new.driver_id,'ride_credit',new.driver_net,new.id) on conflict do nothing;
    end if;
  end if;
  return null;
end $$;

do $$
declare f record;
begin
  for f in select p.oid::regprocedure sig, p.proname from pg_proc p where p.pronamespace='public'::regnamespace and p.proname in
    ('mp_connect_begin','mp_connect_claim','mp_connect_save','mp_seller_get','mp_seller_refresh','mp_seller_problem',
     'mp_payment_seller','my_mp_account','mp_disconnect','pix_prepare','settle_ride')
  loop
    execute format('revoke all on function %s from public, anon, authenticated', f.sig);
    execute format('grant execute on function %s to service_role', f.sig);
    if f.proname in ('my_mp_account','mp_disconnect') then
      execute format('grant execute on function %s to authenticated', f.sig); end if;
  end loop;
end $$;
