-- Seguro de passageiros (APP): qual é, até quando vale e o comprovante.
alter table public.drivers add column insurance_company text check (length(insurance_company) between 2 and 80),
  add column insurance_until date, add column insurance_path text;
create function public.set_driver_insurance(p_company text, p_until date, p_path text)
returns void language plpgsql security definer set search_path='' as $$
declare me public.profiles := public.require_active_user();
begin
  if length(trim(coalesce(p_company,''))) not between 2 and 80 then raise exception 'Informe qual é o seguro'; end if;
  if p_until is null or p_until < current_date then raise exception 'Este seguro já venceu. Envie um que esteja valendo'; end if;
  if p_until > current_date + interval '6 years' then raise exception 'Confira a data de validade'; end if;
  if split_part(coalesce(p_path,''),'/',1) <> me.id::text or p_path !~ '/seguro-[0-9]+\.(jpg|png|pdf)$'
    or not exists(select 1 from storage.objects where bucket_id='driver-documents' and name=p_path) then raise exception 'Envie o comprovante do seguro'; end if;
  update public.drivers set insurance_company=trim(p_company), insurance_until=p_until, insurance_path=p_path, updated_at=now() where user_id=me.id;
  if not found then raise exception 'Envie seu cadastro de motorista primeiro' using errcode='42501'; end if;
end $$;
revoke all on function public.set_driver_insurance(text,date,text) from public, anon;
grant execute on function public.set_driver_insurance(text,date,text) to authenticated, service_role;

-- Conta excluída: o seguro também some.
create or replace function public.clear_client_details() returns trigger language plpgsql security definer set search_path='' as $$
begin
  update public.client_details set birth_date=null, address=null, emergency_name=null, emergency_phone=null, photo_path=null, updated_at=now() where user_id=new.id;
  update public.drivers set insurance_company=null, insurance_until=null, insurance_path=null where user_id=new.id;
  return new;
end $$;
