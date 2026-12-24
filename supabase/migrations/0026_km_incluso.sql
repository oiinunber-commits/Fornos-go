-- O preço inicial já cobre os primeiros quilômetros, como a corrida mínima dos outros aplicativos.
alter table public.platform_settings
  add column moto_free_km numeric(5,2) not null default 0 check (moto_free_km between 0 and 20),
  add column car_free_km numeric(5,2) not null default 0 check (car_free_km between 0 and 20);
grant update (moto_free_km, car_free_km) on public.platform_settings to authenticated;
do $$
declare a text := pg_get_functiondef('public.compute_fare(text,double precision,double precision,double precision,double precision,numeric)'::regprocedure);
  old1 text := 'c.per_km*distance_km'; old2 text := 'c.car_per_km*distance_km';
begin
  if strpos(a, old1)=0 or strpos(a, old2)=0 then raise exception 'compute_fare mudou'; end if;
  execute replace(replace(a, old1, 'c.per_km*greatest(distance_km-s.moto_free_km,0)'), old2, 'c.car_per_km*greatest(distance_km-s.car_free_km,0)');
end $$;
