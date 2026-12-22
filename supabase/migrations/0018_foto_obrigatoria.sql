-- O passageiro precisa ver o rosto de quem vem: sem foto, o motorista não fica online.
create or replace function public.set_driver_online(p_online boolean)
returns boolean language plpgsql security definer set search_path=''
as $$
declare me public.profiles := public.require_active_user(); d public.drivers;
begin
  select * into d from public.drivers where user_id=me.id for update;
  if not found or not d.approved then
    raise exception 'Seu cadastro ainda não foi aprovado' using errcode='42501'; end if;
  if p_online and d.photo_path is null then
    raise exception 'Coloque sua foto primeiro. O passageiro precisa ver quem vai buscar ele'; end if;
  update public.drivers set is_online=coalesce(p_online,false), updated_at=now() where user_id=me.id;
  return coalesce(p_online,false);
end $$;
