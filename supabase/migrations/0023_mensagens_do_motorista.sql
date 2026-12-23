-- Mais mensagens prontas para o motorista avisar o passageiro.
create or replace function public.send_quick_message(p_ride uuid, p_body text)
returns void language plpgsql security definer set search_path=''
as $$
begin
  perform public.require_active_user();
  if p_body is null or p_body <> all(array['Estou descendo','Estou na frente','Estou de camisa clara','Estou de camisa escura','Me espera 2 minutos','Estou chegando','Cheguei, estou na frente','Qual a cor da camisa?','Não estou te achando','Estou preso no trânsito',
    'Estou a caminho','Chego em 2 minutos','Chego em 5 minutos','Pode vir para a frente']) then
    raise exception 'Mensagem inválida'; end if;
  if not exists(select 1 from public.rides r where r.id=p_ride and auth.uid() in (r.passenger_id,r.driver_id) and r.status in ('accepted','arrived','in_progress')) then
    raise exception 'Corrida não encontrada' using errcode='42501'; end if;
  if (select count(*) from public.ride_messages where ride_id=p_ride and sender_id=auth.uid()) >= 20 then raise exception 'Muitas mensagens. Ligue para a pessoa'; end if;
  insert into public.ride_messages(ride_id,sender_id,body) values(p_ride,auth.uid(),p_body);
end $$;
