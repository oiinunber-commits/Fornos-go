-- Conta criada pelo Google chega sem telefone e como passageiro. A pessoa completa
-- uma vez; depois o tipo da conta não muda mais por aqui.
create function public.complete_profile(p_name text, p_phone text, p_role text)
returns void language plpgsql security definer set search_path=''
as $$
declare me public.profiles := public.require_active_user(); tel text := regexp_replace(coalesce(p_phone,''),'[^0-9]','','g');
begin
  perform 1 from public.profiles where id=me.id for update;
  if exists(select 1 from public.profiles where id=me.id and phone is not null) then raise exception 'Seu cadastro já está completo'; end if;
  if length(trim(coalesce(p_name,''))) < 2 then raise exception 'Informe seu nome'; end if;
  if length(tel) not between 10 and 13 then raise exception 'Informe o telefone com DDD'; end if;
  if p_role is null or p_role not in ('passenger','driver') then raise exception 'Escolha passageiro ou motorista'; end if;
  if p_role <> me.role::text and (me.role='admin'
     or exists(select 1 from public.rides where passenger_id=me.id or driver_id=me.id)
     or exists(select 1 from public.drivers where user_id=me.id)) then
    raise exception 'Esta conta já foi usada e não pode mudar de tipo'; end if;
  update public.profiles set full_name=left(trim(p_name),120), phone=tel, role=p_role::public.app_role where id=me.id;
end $$;
revoke all on function public.complete_profile(text,text,text) from public, anon;
grant execute on function public.complete_profile(text,text,text) to authenticated, service_role;
