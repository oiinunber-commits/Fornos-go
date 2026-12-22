-- Dados do cliente: nascimento, endereço, contato de emergência e foto. Tabela separada: só a própria pessoa e o administrador leem.
create table public.client_details (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  birth_date date check (birth_date > '1900-01-01'),
  address text check (length(address) <= 200),
  emergency_name text check (length(emergency_name) <= 80),
  emergency_phone text check (emergency_phone ~ '^[0-9]{10,13}$'),
  photo_path text,
  updated_at timestamptz not null default now()
);
alter table public.client_details enable row level security;
revoke all on public.client_details from anon, authenticated;
grant select on public.client_details to authenticated;
grant all on public.client_details to service_role;
create policy "own details or admin" on public.client_details for select to authenticated using (user_id=auth.uid() or public.is_admin());

-- O nascimento só pode ser informado uma vez: assim o menor de idade não troca a data para passar.
create function public.save_my_details(p_birth date, p_address text, p_emergency_name text, p_emergency_phone text)
returns void language plpgsql security definer set search_path='' as $$
declare me public.profiles := public.require_active_user(); tel text := nullif(regexp_replace(coalesce(p_emergency_phone,''),'[^0-9]','','g'),''); quem text := nullif(trim(coalesce(p_emergency_name,'')),'');
begin
  if p_birth is not null and (p_birth <= '1900-01-01' or p_birth > current_date) then raise exception 'Confira a data de nascimento'; end if;
  if tel is not null and length(tel) not between 10 and 13 then raise exception 'Informe o telefone do contato com DDD'; end if;
  if (tel is null) <> (quem is null) then raise exception 'Informe o nome e o telefone do contato de emergência'; end if;
  insert into public.client_details as d(user_id,birth_date,address,emergency_name,emergency_phone)
    values(me.id, p_birth, nullif(left(trim(coalesce(p_address,'')),200),''), left(quem,80), tel)
  on conflict (user_id) do update set birth_date=coalesce(d.birth_date,excluded.birth_date), address=excluded.address,
    emergency_name=excluded.emergency_name, emergency_phone=excluded.emergency_phone, updated_at=now();
end $$;

create function public.set_client_photo(p_path text) returns void language plpgsql security definer set search_path='' as $$
declare me public.profiles := public.require_active_user();
begin
  if split_part(coalesce(p_path,''),'/',1) <> me.id::text or p_path !~ '/cliente-[0-9]+\.(jpg|png)$'
    or not exists(select 1 from storage.objects where bucket_id='driver-documents' and name=p_path) then raise exception 'Envie uma foto JPG ou PNG'; end if;
  insert into public.client_details(user_id,photo_path) values(me.id,p_path)
  on conflict (user_id) do update set photo_path=excluded.photo_path, updated_at=now();
end $$;

-- Cadastro por e-mail: o nascimento vem junto com o nome e o telefone.
create function public.birth_from_signup() returns trigger language plpgsql security definer set search_path='' as $$
declare t text; d date;
begin
  begin
    select raw_user_meta_data->>'birth_date' into t from auth.users where id=new.id;
    if t ~ '^\d{4}-\d{2}-\d{2}$' then d := t::date; if d > '1900-01-01' and d <= current_date then
      insert into public.client_details(user_id,birth_date) values(new.id,d) on conflict (user_id) do nothing; end if; end if;
  exception when others then null; -- data errada não pode impedir a conta de nascer
  end;
  return new;
end $$;
create trigger profiles_birth_from_signup after insert on public.profiles for each row execute function public.birth_from_signup();

-- Menor de 18 não pede corrida.
create function public.ride_adults_only() returns trigger language plpgsql security definer set search_path='' as $$
begin
  if exists(select 1 from public.client_details where user_id=new.passenger_id and birth_date > current_date - interval '18 years') then
    raise exception 'O FORNOS GO é para maiores de 18 anos. Peça para um responsável chamar a corrida'; end if;
  return new;
end $$;
create trigger rides_adults_only before insert on public.rides for each row execute function public.ride_adults_only();

-- Conta excluída: some tudo daqui também.
create function public.clear_client_details() returns trigger language plpgsql security definer set search_path='' as $$
begin
  update public.client_details set birth_date=null, address=null, emergency_name=null, emergency_phone=null, photo_path=null, updated_at=now() where user_id=new.id;
  return new;
end $$;
create trigger profiles_clear_details after update of full_name on public.profiles for each row
  when (new.full_name='Conta excluída' and new.email is null) execute function public.clear_client_details();

-- O motorista vê a foto de quem pediu, só durante a corrida. Se a corrida é para outra pessoa, não mostra.
create or replace function public.sees_driver_photo(p_name text)
returns boolean language sql stable security definer set search_path=''
as $$ select exists(select 1 from public.drivers d join public.rides r on r.driver_id=d.user_id
    where d.photo_path=p_name and r.passenger_id=auth.uid() and r.status in ('accepted','arrived','in_progress'))
  or exists(select 1 from public.client_details c join public.rides r on r.passenger_id=c.user_id
    where c.photo_path=p_name and r.driver_id=auth.uid() and r.rider_name is null and r.status in ('accepted','arrived','in_progress')) $$;

create or replace function public.ride_contact(p_ride uuid)
returns table(name text, phone text, vehicle_model text, plate text, pickup_lat double precision,
  pickup_lng double precision, destination_lat double precision, destination_lng double precision, pix_paid boolean, rating numeric, trips integer, photo_path text, praise text[])
language sql stable security definer set search_path=''
as $$
  select case when r.driver_id=auth.uid() then coalesce(r.rider_name,p.full_name) else p.full_name end,
    case when r.driver_id=auth.uid() then coalesce(r.rider_phone,p.phone) else p.phone end, d.vehicle_model, d.plate,
    r.pickup_lat, r.pickup_lng, r.destination_lat, r.destination_lng,
    exists(select 1 from public.payment_records x where x.ride_id=r.id and x.method='pix' and x.status='approved'),
    (select round(avg(a.stars),1) from public.ride_ratings a where a.rated_id=p.id),
    (select count(*)::integer from public.rides c where p.id in (c.driver_id,c.passenger_id) and c.status='completed'),
    case when r.passenger_id=auth.uid() then d.photo_path when r.rider_name is null then (select c.photo_path from public.client_details c where c.user_id=p.id) end,
    -- os elogios que a pessoa mais recebe, só de avaliações 4 e 5
    array(select t from public.ride_ratings a, unnest(a.tags) t where a.rated_id=p.id and a.stars>=4 group by t order by count(*) desc, t limit 3)
  from public.rides r
  join public.profiles p on p.id = case when r.passenger_id=auth.uid() then r.driver_id else r.passenger_id end
  left join public.drivers d on d.user_id=p.id
  where r.id=p_ride and r.status in ('accepted','arrived','in_progress')
    and (r.passenger_id=auth.uid() or r.driver_id=auth.uid())
$$;

revoke all on function public.save_my_details(date,text,text,text), public.set_client_photo(text), public.birth_from_signup(), public.ride_adults_only(), public.clear_client_details() from public, anon, authenticated;
grant execute on function public.save_my_details(date,text,text,text), public.set_client_photo(text) to authenticated, service_role;
