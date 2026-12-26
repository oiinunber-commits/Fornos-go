-- O nome do aplicativo é AEL.
create or replace function public.ride_adults_only() returns trigger language plpgsql security definer set search_path='' as $$
begin
  if exists(select 1 from public.client_details where user_id=new.passenger_id and birth_date > current_date - interval '18 years') then
    raise exception 'O AEL é para maiores de 18 anos. Peça para um responsável chamar a corrida'; end if;
  return new;
end $$;
