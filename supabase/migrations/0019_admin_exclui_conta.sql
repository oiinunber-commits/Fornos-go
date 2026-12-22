-- O administrador pode excluir a conta de um motorista (de teste, por exemplo). As corridas ficam sem nome.
create policy "admin deletes documents of closed drivers" on storage.objects for delete to authenticated
  using (bucket_id='driver-documents' and public.is_admin()
    and not exists(select 1 from public.drivers d where d.user_id::text=(storage.foldername(name))[1] and d.approved));

-- passo 1: confere se pode, desliga o motorista e devolve os arquivos que o app deve apagar
create function public.admin_close_account(p_user uuid) returns setof text language plpgsql security definer set search_path='' as $$
declare adm uuid := public.require_admin(); p public.profiles;
begin
  select * into p from public.profiles where id=p_user for update;
  if not found then raise exception 'Conta não encontrada'; end if;
  if p.role='admin' then raise exception 'Conta de administrador não pode ser excluída por aqui'; end if;
  if exists(select 1 from public.rides where p_user in (passenger_id,driver_id) and status in ('requested','accepted','arrived','in_progress')) then
    raise exception 'Essa conta está em uma corrida. Termine ou cancele antes de excluir'; end if;
  if exists(select 1 from public.food_stores where owner_id=p_user) or exists(select 1 from public.food_couriers where user_id=p_user) then
    raise exception 'Essa conta também é usada no Fornos Food'; end if;
  update public.drivers set approved=false, is_online=false, application_status='rejected', rejection_reason='Conta em exclusão' where user_id=p_user;
  update public.profiles set driver_approved=false where id=p_user;
  return query select name from storage.objects where bucket_id='driver-documents' and split_part(name,'/',1)=p_user::text;
end $$;

-- passo 2: apaga
create function public.admin_delete_account(p_user uuid) returns void language plpgsql security definer set search_path='' as $$
declare adm uuid := public.require_admin(); bal numeric;
begin
  perform public.admin_close_account(p_user);
  if exists(select 1 from storage.objects where bucket_id='driver-documents' and split_part(name,'/',1)=p_user::text) then
    raise exception 'Não foi possível apagar os documentos. Tente de novo'; end if;
  select coalesce(sum(amount),0) into bal from public.wallet_entries where driver_id=p_user;
  if bal <> 0 then insert into public.wallet_entries(driver_id,kind,amount,note) values(p_user,'adjust',-bal,'Conta excluída pelo administrador'); end if;
  delete from public.saved_places where user_id=p_user;
  delete from public.ride_messages where sender_id=p_user;
  delete from public.ride_live_location where ride_id in (select id from public.rides where p_user in (passenger_id,driver_id));
  delete from public.ride_track_points where ride_id in (select id from public.rides where p_user in (passenger_id,driver_id));
  update public.rides set rider_name=null, rider_phone=null where passenger_id=p_user;
  update public.drivers set plate=null, vehicle_model='', document_storage_path=null, vehicle_document_path=null, record_path=null, photo_path=null,
    pix_key=null, pix_key_type=null, current_lat=null, current_lng=null, rejection_reason='Conta excluída' where user_id=p_user;
  update public.profiles set full_name='Conta excluída', phone=null, email=null, is_blocked=true where id=p_user;
  delete from auth.identities where user_id=p_user;
  delete from auth.sessions where user_id=p_user;
  update auth.users set email='excluida-'||id||'@conta.invalid', phone=null, encrypted_password='', raw_user_meta_data='{}', raw_app_meta_data='{}', banned_until='2999-01-01' where id=p_user;
  insert into public.admin_actions(admin_id,action,target_id,details) values(adm,'account_deleted',p_user,jsonb_build_object('balance',bal));
end $$;
revoke all on function public.admin_close_account(uuid), public.admin_delete_account(uuid) from public, anon;
grant execute on function public.admin_close_account(uuid), public.admin_delete_account(uuid) to authenticated;
