-- Excluir a conta. As corridas ficam sem nome (exigência fiscal e de segurança); o resto é apagado.
create policy "driver deletes own documents when closed" on storage.objects for delete to authenticated
  using (bucket_id='driver-documents' and (storage.foldername(name))[1]=auth.uid()::text
    and not exists(select 1 from public.drivers d where d.user_id=auth.uid() and d.approved));

-- passo 1: confere se pode e devolve os arquivos que o app deve apagar
create function public.close_account() returns setof text language plpgsql security definer set search_path='' as $$
declare me uuid := auth.uid(); bal numeric;
begin
  if me is null then raise exception 'Entre na sua conta' using errcode='42501'; end if;
  if public.is_admin() then raise exception 'A conta de administrador não pode ser excluída pelo app'; end if;
  if exists(select 1 from public.rides where me in (passenger_id,driver_id) and status in ('requested','accepted','arrived','in_progress')) then
    raise exception 'Termine ou cancele a corrida atual antes de excluir a conta'; end if;
  select coalesce(sum(amount),0) into bal from public.wallet_entries where driver_id=me;
  if bal > 0 then raise exception 'Você ainda tem R$ % de crédito. Fale com o suporte para receber antes de excluir', replace(to_char(bal,'FM999990.00'),'.',','); end if;
  if exists(select 1 from public.food_stores where owner_id=me) or exists(select 1 from public.food_couriers where user_id=me) then
    raise exception 'Esta conta também é usada no Fornos Food. Peça a exclusão ao suporte'; end if;
  update public.drivers set approved=false, is_online=false, application_status='rejected', rejection_reason='Conta em exclusão' where user_id=me;
  update public.profiles set driver_approved=false where id=me;
  return query select name from storage.objects where bucket_id='driver-documents' and split_part(name,'/',1)=me::text;
end $$;

-- passo 2: apaga
create function public.delete_my_account() returns void language plpgsql security definer set search_path='' as $$
declare me uuid := auth.uid();
begin
  perform public.close_account();
  if exists(select 1 from storage.objects where bucket_id='driver-documents' and split_part(name,'/',1)=me::text) then
    raise exception 'Não foi possível apagar seus documentos. Tente de novo'; end if;
  delete from public.saved_places where user_id=me;
  delete from public.ride_messages where sender_id=me;
  delete from public.ride_live_location where ride_id in (select id from public.rides where me in (passenger_id,driver_id));
  delete from public.ride_track_points where ride_id in (select id from public.rides where me in (passenger_id,driver_id));
  update public.rides set rider_name=null, rider_phone=null where passenger_id=me;
  update public.drivers set plate=null, vehicle_model='', document_storage_path=null, vehicle_document_path=null, record_path=null, photo_path=null,
    pix_key=null, pix_key_type=null, current_lat=null, current_lng=null, rejection_reason='Conta excluída' where user_id=me;
  update public.profiles set full_name='Conta excluída', phone=null, email=null, is_blocked=true where id=me;
  delete from auth.identities where user_id=me;
  delete from auth.sessions where user_id=me;
  update auth.users set email='excluida-'||id||'@conta.invalid', phone=null, encrypted_password='', raw_user_meta_data='{}', raw_app_meta_data='{}', banned_until='2999-01-01' where id=me;
end $$;

revoke all on function public.close_account(), public.delete_my_account() from public, anon;
grant execute on function public.close_account(), public.delete_my_account() to authenticated;
