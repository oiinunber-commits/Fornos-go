-- Crédito dado pelo administrador é bônus: paga a taxa das corridas, mas não pode ser sacado.
-- A taxa gasta primeiro o bônus. O cálculo segue a ordem do extrato.
create or replace function public.wallet_bonus(p_driver uuid)
returns numeric language plpgsql stable security definer set search_path=''
as $$
declare e record; b numeric := 0;
begin
  for e in select amount from public.wallet_entries where driver_id=p_driver and kind in ('adjust','ride_fee') order by id loop
    b := greatest(b+e.amount, 0);
  end loop;
  return least(b, greatest(public.wallet_balance(p_driver),0));
end $$;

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
  if p_amount > public.wallet_balance(me.id)-public.wallet_bonus(me.id) then
    raise exception 'Saldo insuficiente para saque. Crédito de bônus só paga a taxa das corridas'; end if;
  insert into public.payout_requests(driver_id,amount,pix_key) values(me.id,p_amount,trim(p_pix_key)) returning * into q;
  insert into public.wallet_entries(driver_id,kind,amount,payout_id) values(me.id,'payout',-p_amount,q.id);
  return q;
end $$;

drop function public.my_wallet();
create function public.my_wallet()
returns table(balance numeric, cash_limit numeric, min_topup numeric, min_payout numeric, commission_percent numeric,
  bonus numeric, withdrawable numeric)
language sql stable security definer set search_path=''
as $$ select w.b, round(public.cash_limit(auth.uid()),2), s.min_topup, s.min_payout, s.commission_percent, w.x, greatest(w.b-w.x,0)
  from public.platform_settings s, (select public.wallet_balance(auth.uid()) b, public.wallet_bonus(auth.uid()) x) w
  where s.id=1 and auth.uid() is not null $$;

revoke all on function public.wallet_bonus(uuid), public.my_wallet() from public, anon, authenticated;
grant execute on function public.wallet_bonus(uuid), public.my_wallet() to service_role;
grant execute on function public.my_wallet() to authenticated;
