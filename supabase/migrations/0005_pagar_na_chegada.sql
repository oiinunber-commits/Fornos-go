-- O passageiro só paga quando o motorista chega ao local de embarque.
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
  -- mínimo do Mercado Pago é 30 min; a folga cobre novas tentativas de criação
  insert into public.payment_records(ride_id,provider,method,amount,status,expires_at)
  values(p_ride,'mercadopago','pix',r.estimated_fare,'creating',
    date_trunc('second',now())+interval '36 minutes') returning * into x;
  return x;
end $$;
