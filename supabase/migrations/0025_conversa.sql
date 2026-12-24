-- Conversa livre entre passageiro e motorista, só durante a corrida.
create function public.send_message(p_ride uuid, p_body text)
returns void language plpgsql security definer set search_path=''
as $$
declare t text := trim(regexp_replace(coalesce(p_body,''),'\s+',' ','g'));
begin
  perform public.require_active_user();
  if length(t) not between 1 and 300 then raise exception 'A mensagem pode ter até 300 letras'; end if;
  if not exists(select 1 from public.rides r where r.id=p_ride and auth.uid() in (r.passenger_id,r.driver_id) and r.status in ('accepted','arrived','in_progress')) then
    raise exception 'A conversa funciona só durante a corrida' using errcode='42501'; end if;
  if (select count(*) from public.ride_messages where ride_id=p_ride and sender_id=auth.uid() and created_at > now()-interval '1 minute') >= 15
    or (select count(*) from public.ride_messages where ride_id=p_ride and sender_id=auth.uid()) >= 150 then
    raise exception 'Muitas mensagens seguidas. Ligue para a pessoa'; end if;
  insert into public.ride_messages(ride_id,sender_id,body) values(p_ride,auth.uid(),t);
end $$;
revoke all on function public.send_message(uuid,text) from public, anon;
grant execute on function public.send_message(uuid,text) to authenticated;
