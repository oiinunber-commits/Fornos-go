-- O passageiro paga direto ao motorista, em dinheiro ou no Pix dele, quando ele
-- chega. A comissão sai do crédito do motorista nos dois casos.
alter table public.platform_settings add column pix_direct boolean not null default true;
grant update (pix_direct) on public.platform_settings to authenticated;
alter table public.drivers
  add column pix_key text,
  add column pix_key_type text check (pix_key_type in ('cpf','phone','email','random')),
  add constraint driver_pix_key check ((pix_key is null) = (pix_key_type is null));
alter table public.rides add column paid_direct_at timestamptz;

create function public.set_pix_key(p_type text, p_key text)
returns void language plpgsql security definer set search_path=''
as $$
declare me public.profiles := public.require_active_user(); k text := lower(trim(coalesce(p_key,''))); n text := regexp_replace(coalesce(p_key,''),'\D','','g');
begin
  if p_type='cpf' then
    if length(n) not in (11,14) then raise exception 'CPF com 11 números, ou CNPJ com 14'; end if; k := n;
  elsif p_type='phone' then
    if length(n) in (12,13) and n like '55%' then n := substr(n,3); end if;
    if length(n)<>11 then raise exception 'Celular com DDD, 11 números'; end if; k := '+55'||n;
  elsif p_type='email' then
    if k !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' or length(k) > 77 then raise exception 'E-mail inválido'; end if;
  elsif p_type='random' then
    if k !~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$' then raise exception 'Chave aleatória inválida. Copie do app do seu banco'; end if;
  else raise exception 'Escolha o tipo da chave'; end if;
  if exists(select 1 from public.rides where driver_id=me.id and status in ('accepted','arrived','in_progress')) then
    raise exception 'Termine a corrida atual antes de trocar a chave'; end if;
  update public.drivers set pix_key=k, pix_key_type=p_type where user_id=me.id;
  if not found then raise exception 'Envie seu cadastro de motorista primeiro' using errcode='42501'; end if;
end $$;

create function public.my_pix()
returns table(direct boolean, pix_key text, pix_key_type text)
language sql stable security definer set search_path=''
as $$ select s.pix_direct, d.pix_key, d.pix_key_type from public.platform_settings s
  left join public.drivers d on d.user_id=auth.uid() where s.id=1 and auth.uid() is not null $$;

-- A chave só aparece para o passageiro daquela corrida, depois que o motorista chega.
create function public.ride_pix_key(p_ride uuid)
returns table(pix_key text, name text)
language sql stable security definer set search_path=''
as $$ select d.pix_key, p.full_name from public.rides r
  join public.drivers d on d.user_id=r.driver_id join public.profiles p on p.id=r.driver_id
  where r.id=p_ride and r.passenger_id=auth.uid() and r.payment_method='pix' and d.pix_key is not null
    and (r.status='arrived' or (r.status='in_progress' and r.paid_direct_at is not null))
    and (select s.pix_direct from public.platform_settings s where s.id=1) $$;

create or replace function public.available_rides(p_lat double precision default null, p_lng double precision default null)
returns table(id uuid, origin_text text, destination_text text, category text, payment_method text,
  distance_km numeric, estimated_fare numeric, km_to_pickup numeric, created_at timestamptz)
language plpgsql stable security definer set search_path=''
as $$
declare me public.profiles := public.require_active_user(); d public.drivers; radius numeric; can_cash numeric := public.cash_limit(auth.uid()); direct boolean;
begin
  select * into d from public.drivers where user_id=me.id;
  if not found or not d.approved or not d.is_online then return; end if;
  if exists(select 1 from public.rides a where a.driver_id=me.id and a.status in ('accepted','arrived','in_progress')) then return; end if;
  if p_lat is null or p_lng is null then p_lat := d.current_lat; p_lng := d.current_lng; end if;
  if p_lat is null or p_lng is null then return; end if;
  select s.driver_radius_km, s.pix_direct into strict radius, direct from public.platform_settings s where s.id=1;
  return query
    select x.* from (
      select r.id,r.origin_text,r.destination_text,r.category,r.payment_method,r.distance_km,r.estimated_fare,
        round(public.straight_km(p_lat,p_lng,r.pickup_lat,r.pickup_lng)::numeric,1) as km, r.created_at
      from public.rides r
      where r.status='requested' and r.category=d.vehicle_type
        and r.created_at > now()-interval '20 minutes'
        and (r.payment_method='cash' or not direct or d.pix_key is not null)
        and ((r.payment_method='pix' and not direct) or can_cash is null or r.estimated_fare <= can_cash)) x
    where x.km <= radius order by x.km, x.created_at limit 20;
end $$;

create or replace function public.accept_ride(p_ride uuid)
returns public.rides language plpgsql security definer set search_path=''
as $$
declare d public.drivers; r public.rides; direct boolean;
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
  select s.pix_direct into strict direct from public.platform_settings s where s.id=1;
  if r.payment_method='pix' and direct and d.pix_key is null then
    raise exception 'Cadastre sua chave Pix em Ganhos para aceitar corridas em Pix'; end if;
  if (r.payment_method='cash' or direct) and r.estimated_fare > public.cash_limit(d.user_id) then
    raise exception 'Seu crédito não cobre a taxa desta corrida. Recarregue em Ganhos'; end if;
  update public.rides set driver_id=d.user_id, status='accepted', accepted_at=now(), updated_at=now()
    where id=p_ride returning * into r;
  return r;
end $$;

create or replace function public.advance_ride(p_ride uuid, p_to public.ride_status)
returns public.rides language plpgsql security definer set search_path=''
as $$
declare r public.rides; s public.platform_settings; paid boolean; direct boolean := false;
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
    paid := r.paid_direct_at is not null or exists(select 1 from public.payment_records where ride_id=r.id and status='approved');
    -- Pix direto: iniciar a viagem é o motorista dizendo que recebeu
    if not paid and p_to='in_progress' and s.pix_direct then direct := true; paid := true; end if;
    if not paid and p_to='in_progress' and s.pix_required_before_start then
      raise exception 'Aguardando o pagamento Pix do passageiro'; end if;
    if not paid and p_to='completed' then
      raise exception 'O pagamento Pix ainda não foi confirmado'; end if;
  end if;
  update public.rides set status=p_to, updated_at=now(), paid_direct_at=case when direct then now() else paid_direct_at end,
    completed_at=case when p_to='completed' then now() end,
    final_fare=case when p_to='completed' then estimated_fare end,
    platform_fee=case when p_to='completed' then round(estimated_fare*s.commission_percent/100,2) end,
    driver_net=case when p_to='completed' then estimated_fare-round(estimated_fare*s.commission_percent/100,2) end
    where id=p_ride returning * into r;
  if p_to='completed' and (r.payment_method='cash' or r.paid_direct_at is not null) then
    insert into public.payment_records(ride_id,provider,method,amount,status,paid_at)
    values(r.id,case when r.payment_method='cash' then 'cash' else 'direct' end,
      case when r.payment_method='cash' then 'cash' else 'pix_direct' end,r.final_fare,'approved',coalesce(r.paid_direct_at,now()));
  end if;
  return r;
end $$;

create or replace function public.pix_prepare(p_ride uuid, p_user uuid, p_split boolean default true)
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
  if (select s.pix_direct from public.platform_settings s where s.id=1) then
    raise exception 'O Pix desta corrida é pago direto ao motorista. Atualize o aplicativo'; end if;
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
    if (new.payment_method='cash' or new.paid_direct_at is not null) and new.platform_fee > 0 then
      insert into public.wallet_entries(driver_id,kind,amount,ride_id) values(new.driver_id,'ride_fee',-new.platform_fee,new.id) on conflict do nothing;
    elsif new.payment_method='pix' and new.paid_direct_at is null and new.driver_net > 0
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
  for f in select p.oid::regprocedure sig from pg_proc p where p.pronamespace='public'::regnamespace and p.proname in ('set_pix_key','my_pix','ride_pix_key')
  loop
    execute format('revoke all on function %s from public, anon', f.sig);
    execute format('grant execute on function %s to authenticated, service_role', f.sig);
  end loop;
end $$;
