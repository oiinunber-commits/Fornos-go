-- Lista de cidades para a pessoa escolher nas Configurações. Só nome e centro: os preços continuam só do administrador.
create function public.service_cities()
returns table(name text, lat double precision, lng double precision)
language sql stable security definer set search_path=''
as $$ select c.name, c.lat, c.lng from public.city_prices c order by c.name $$;
revoke all on function public.service_cities() from public, anon;
grant execute on function public.service_cities() to authenticated, service_role;
