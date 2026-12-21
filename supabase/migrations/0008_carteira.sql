-- Carteira do motorista: crédito pré-pago para a taxa das corridas em dinheiro,
-- saldo das corridas em Pix e pedidos de saque. O saldo é sempre a soma do extrato.
alter table public.platform_settings
  add column min_topup numeric(10,2) not null default 10 check (min_topup between 1 and 500),
  add column min_payout numeric(10,2) not null default 10 check (min_payout between 1 and 1000),
  add column cash_requires_credit boolean not null default true;
grant update (min_topup, min_payout, cash_requires_credit) on public.platform_settings to authenticated;

create table public.payout_requests (
  id uuid primary key default gen_random_uuid(),
  driver_id uuid not null references public.profiles(id),
  amount numeric(10,2) not null check (amount > 0),
  pix_key text not null check (length(pix_key) between 5 and 140),
  status text not null default 'requested' check (status in ('requested','paid','rejected')),
  note text,
  created_at timestamptz not null default now(),
  resolved_at timestamptz,
  resolved_by uuid references public.profiles(id)
);
create unique index payout_one_open on public.payout_requests(driver_id) where status='requested';

create table public.wallet_entries (
  id bigint generated always as identity primary key,
  driver_id uuid not null references public.profiles(id),
  kind text not null check (kind in ('topup','topup_reversed','ride_fee','ride_credit','payout','payout_returned','adjust')),
  amount numeric(10,2) not null check (amount <> 0),
  ride_id uuid references public.rides(id),
  payment_id uuid references public.payment_records(id),
  payout_id uuid references public.payout_requests(id),
  note text,
  created_at timestamptz not null default now(),
  unique (ride_id, kind), unique (payment_id, kind), unique (payout_id, kind)
);
create index wallet_driver_idx on public.wallet_entries(driver_id, id desc);

-- a mesma tabela de cobranças Pix atende corrida ou recarga
alter table public.payment_records alter column ride_id drop not null,
  add column driver_id uuid references public.profiles(id),
  add constraint payment_target check ((ride_id is null) <> (driver_id is null));

alter table public.wallet_entries enable row level security;
alter table public.payout_requests enable row level security;
revoke all on public.wallet_entries, public.payout_requests from anon, authenticated;
grant select on public.wallet_entries, public.payout_requests to authenticated;
grant all on public.wallet_entries, public.payout_requests to service_role;
create policy "wallet own or admin" on public.wallet_entries for select to authenticated using (driver_id=auth.uid() or public.is_admin());
create policy "payouts own or admin" on public.payout_requests for select to authenticated using (driver_id=auth.uid() or public.is_admin());
create policy "topups own" on public.payment_records for select to authenticated using (driver_id=auth.uid());

create or replace function public.wallet_balance(p_driver uuid)
returns numeric language sql stable security definer set search_path=''
as $$ select coalesce(sum(amount),0) from public.wallet_entries where driver_id=p_driver $$;

-- Maior corrida em dinheiro que o crédito cobre. Nulo = sem limite.
create or replace function public.cash_limit(p_driver uuid)
returns numeric language sql stable security definer set search_path=''
as $$ select case when not s.cash_requires_credit or s.commission_percent=0 then null
  else greatest(public.wallet_balance(p_driver),0)*100/s.commission_percent end from public.platform_settings s where s.id=1 $$;

create or replace function public.settle_ride()
returns trigger language plpgsql security definer set search_path=''
as $$
begin
  if new.status='completed' and old.status is distinct from new.status then
    if new.payment_method='cash' and new.platform_fee > 0 then
      insert into public.wallet_entries(driver_id,kind,amount,ride_id) values(new.driver_id,'ride_fee',-new.platform_fee,new.id) on conflict do nothing;
    elsif new.payment_method='pix' and new.driver_net > 0 then
      insert into public.wallet_entries(driver_id,kind,amount,ride_id) values(new.driver_id,'ride_credit',new.driver_net,new.id) on conflict do nothing;
    end if;
  end if;
  return null;
end $$;
create trigger rides_settle after update on public.rides for each row execute function public.settle_ride();

create or replace function public.available_rides(p_lat double precision default null, p_lng double precision default null)
returns table(id uuid, origin_text text, destination_text text, category text, payment_method text,
  distance_km numeric, estimated_fare numeric, km_to_pickup numeric, created_at timestamptz)
language plpgsql stable security definer set search_path=''
as $$
declare me public.profiles := public.require_active_user(); d public.drivers; radius numeric; can_cash numeric := public.cash_limit(auth.uid());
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
        and r.created_at > now()-interval '20 minutes'
        and (r.payment_method='pix' or can_cash is null or r.estimated_fare <= can_cash)) x
    where x.km <= radius order by x.km, x.created_at limit 20;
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
  if r.payment_method='cash' and r.estimated_fare > public.cash_limit(d.user_id) then
    raise exception 'Seu crédito não cobre a taxa desta corrida em dinheiro. Recarregue em Ganhos'; end if;
  update public.rides set driver_id=d.user_id, status='accepted', accepted_at=now(), updated_at=now()
    where id=p_ride returning * into r;
  return r;
end $$;

-- ------------------------------------------------------------- recarga
create or replace function public.topup_prepare(p_user uuid, p_amount numeric)
returns public.payment_records language plpgsql security definer set search_path=''
as $$
declare x public.payment_records; s public.platform_settings;
begin
  perform 1 from public.drivers where user_id=p_user for update;
  if not found or exists(select 1 from public.profiles where id=p_user and (is_blocked or role<>'driver')) then
    raise exception 'Envie seu cadastro de motorista primeiro' using errcode='42501'; end if;
  select * into strict s from public.platform_settings where id=1;
  if p_amount is null or p_amount <> round(p_amount,2) or p_amount < s.min_topup or p_amount > 500 then
    raise exception 'A recarga vai de R$ % a R$ 500', replace(to_char(s.min_topup,'FM990.00'),'.',','); end if;
  select * into x from public.payment_records where driver_id=p_user and amount=p_amount
    and ((status='pending' and expires_at > now()+interval '2 minutes') or (status='creating' and created_at > now()-interval '4 minutes'))
    order by created_at desc limit 1;
  if found then return x; end if;
  if (select count(*) from public.payment_records where driver_id=p_user and created_at > now()-interval '1 hour') >= 10 then
    raise exception 'Muitas tentativas. Aguarde um pouco'; end if;
  insert into public.payment_records(driver_id,provider,method,amount,status,expires_at)
  values(p_user,'mercadopago','pix',p_amount,'creating',date_trunc('second',now())+interval '36 minutes') returning * into x;
  return x;
end $$;

create or replace function public.topup_apply(p_payment uuid, p_provider_id text, p_status text, p_amount numeric)
returns text language plpgsql security definer set search_path=''
as $$
declare x public.payment_records; st text;
begin
  select * into x from public.payment_records where id=p_payment for update;
  if x.provider_payment_id is not null and x.provider_payment_id <> p_provider_id then return 'provider_mismatch'; end if;
  if p_amount is distinct from x.amount then
    update public.payment_records set last_error='Valor divergente no provedor: '||coalesce(p_amount::text,'nulo'), updated_at=now() where id=x.id;
    return 'amount_mismatch'; end if;
  st := case
    when p_status in ('refunded','charged_back') then p_status
    when x.status in ('refunded','charged_back','refund_pending') then x.status
    when p_status='approved' then 'approved'
    when p_status in ('cancelled','rejected') and x.status in ('creating','pending','cancel_pending') then p_status
    else x.status end;
  if st='approved' then
    insert into public.wallet_entries(driver_id,kind,amount,payment_id) values(x.driver_id,'topup',x.amount,x.id) on conflict do nothing;
  elsif st in ('refunded','charged_back') and exists(select 1 from public.wallet_entries where payment_id=x.id and kind='topup') then
    insert into public.wallet_entries(driver_id,kind,amount,payment_id) values(x.driver_id,'topup_reversed',-x.amount,x.id) on conflict do nothing;
  end if;
  update public.payment_records set provider_payment_id=p_provider_id, status=st, last_error=null, updated_at=now(),
    paid_at=case when st='approved' then coalesce(paid_at,now()) else paid_at end,
    refunded_at=case when st='refunded' then coalesce(refunded_at,now()) else refunded_at end where id=x.id;
  return st;
end $$;

create or replace function public.pix_apply(p_payment uuid, p_provider_id text, p_status text, p_amount numeric)
returns text language plpgsql security definer set search_path=''
as $$
declare x public.payment_records; r public.rides; new_status text; rid uuid;
begin
  select * into x from public.payment_records where id=p_payment;
  if not found then return 'unknown_payment'; end if;
  if x.driver_id is not null then return public.topup_apply(p_payment,p_provider_id,p_status,p_amount); end if;
  rid := x.ride_id;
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

-- --------------------------------------------------------------- saque
create or replace function public.request_payout(p_amount numeric, p_pix_key text)
returns public.payout_requests language plpgsql security definer set search_path=''
as $$
declare me public.profiles := public.require_active_user(); q public.payout_requests; s public.platform_settings;
begin
  perform 1 from public.drivers where user_id=me.id for update;   -- dois toques entram em fila
  if not found then raise exception 'Conta não é de motorista' using errcode='42501'; end if;
  select * into strict s from public.platform_settings where id=1;
  if p_amount is null or p_amount <> round(p_amount,2) or p_amount < s.min_payout then
    raise exception 'O saque mínimo é R$ %', replace(to_char(s.min_payout,'FM990.00'),'.',','); end if;
  if length(trim(coalesce(p_pix_key,''))) not between 5 and 140 then raise exception 'Informe sua chave Pix'; end if;
  if exists(select 1 from public.rides where driver_id=me.id and status in ('accepted','arrived','in_progress')) then
    raise exception 'Termine a corrida atual antes de pedir o saque'; end if;
  if exists(select 1 from public.payout_requests where driver_id=me.id and status='requested') then
    raise exception 'Você já tem um saque aguardando'; end if;
  if p_amount > public.wallet_balance(me.id) then raise exception 'Saldo insuficiente'; end if;
  insert into public.payout_requests(driver_id,amount,pix_key) values(me.id,p_amount,trim(p_pix_key)) returning * into q;
  insert into public.wallet_entries(driver_id,kind,amount,payout_id) values(me.id,'payout',-p_amount,q.id);
  return q;
end $$;

-- O administrador faz o Pix pelo banco dele e registra aqui. O app não movimenta dinheiro.
create or replace function public.admin_resolve_payout(p_payout uuid, p_paid boolean, p_note text default null)
returns void language plpgsql security definer set search_path=''
as $$
declare adm uuid := public.require_admin(); q public.payout_requests;
begin
  if p_paid is null then raise exception 'Decisão obrigatória'; end if;
  select * into q from public.payout_requests where id=p_payout for update;
  if not found or q.status <> 'requested' then raise exception 'Este saque já foi resolvido'; end if;
  if not p_paid and length(trim(coalesce(p_note,''))) < 3 then raise exception 'Informe o motivo'; end if;
  update public.payout_requests set status=case when p_paid then 'paid' else 'rejected' end, note=p_note, resolved_at=now(), resolved_by=adm where id=q.id;
  if not p_paid then insert into public.wallet_entries(driver_id,kind,amount,payout_id,note) values(q.driver_id,'payout_returned',q.amount,q.id,p_note); end if;
  insert into public.admin_actions(admin_id,action,target_id,details)
  values(adm,case when p_paid then 'payout_paid' else 'payout_rejected' end,q.driver_id,jsonb_build_object('payout',q.id,'amount',q.amount,'note',p_note));
end $$;

create or replace function public.admin_adjust_wallet(p_driver uuid, p_amount numeric, p_reason text)
returns void language plpgsql security definer set search_path=''
as $$
declare adm uuid := public.require_admin();
begin
  if p_amount is null or p_amount=0 or abs(p_amount) > 1000 or p_amount <> round(p_amount,2) then raise exception 'Valor inválido'; end if;
  if length(trim(coalesce(p_reason,''))) < 3 then raise exception 'Informe o motivo'; end if;
  perform 1 from public.drivers where user_id=p_driver for update;
  if not found then raise exception 'Motorista não encontrado'; end if;
  insert into public.wallet_entries(driver_id,kind,amount,note) values(p_driver,'adjust',p_amount,trim(p_reason));
  insert into public.admin_actions(admin_id,action,target_id,details) values(adm,'wallet_adjust',p_driver,jsonb_build_object('amount',p_amount,'reason',p_reason));
end $$;

create or replace function public.my_wallet()
returns table(balance numeric, cash_limit numeric, min_topup numeric, min_payout numeric, commission_percent numeric)
language sql stable security definer set search_path=''
as $$ select public.wallet_balance(auth.uid()), round(public.cash_limit(auth.uid()),2), s.min_topup, s.min_payout, s.commission_percent
  from public.platform_settings s where s.id=1 and auth.uid() is not null $$;

create or replace function public.admin_finance()
returns table(fees_month numeric, fees_total numeric, rides_month bigint, owed_to_drivers numeric, pending_payouts numeric)
language plpgsql stable security definer set search_path=''
as $$
declare m timestamptz := date_trunc('month', now() at time zone 'America/Sao_Paulo') at time zone 'America/Sao_Paulo';
begin
  perform public.require_admin();
  return query select
    (select coalesce(sum(r.platform_fee),0) from public.rides r where r.status='completed' and r.completed_at>=m),
    (select coalesce(sum(r.platform_fee),0) from public.rides r where r.status='completed'),
    (select count(*) from public.rides r where r.status='completed' and r.completed_at>=m),
    (select coalesce(sum(b),0) from (select greatest(sum(w.amount),0) b from public.wallet_entries w group by w.driver_id) t),
    (select coalesce(sum(q.amount),0) from public.payout_requests q where q.status='requested');
end $$;

create or replace function public.admin_balances()
returns table(driver_id uuid, balance numeric)
language plpgsql stable security definer set search_path=''
as $$ begin perform public.require_admin();
  return query select w.driver_id, sum(w.amount) from public.wallet_entries w group by w.driver_id; end $$;

do $$
declare f record;
begin
  for f in select p.oid::regprocedure sig, p.proname from pg_proc p where p.pronamespace='public'::regnamespace and p.proname in
    ('wallet_balance','cash_limit','settle_ride','topup_prepare','topup_apply','request_payout','admin_resolve_payout','admin_adjust_wallet','my_wallet','admin_finance','admin_balances')
  loop
    execute format('revoke all on function %s from public, anon, authenticated', f.sig);
    execute format('grant execute on function %s to service_role', f.sig);
    if f.proname in ('request_payout','admin_resolve_payout','admin_adjust_wallet','my_wallet','admin_finance','admin_balances') then
      execute format('grant execute on function %s to authenticated', f.sig); end if;
  end loop;
end $$;
