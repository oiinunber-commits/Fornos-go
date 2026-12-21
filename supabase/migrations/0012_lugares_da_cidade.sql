-- Lugares que o mapa público não conhece (comércio, casas de show, etc.). Quem usa o
-- app marca no mapa; depois que o administrador aprova, aparece para todos dali.
create table public.local_places (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(name) between 2 and 80),
  detail text not null default '' check (length(detail) <= 200),
  lat double precision not null check (lat between -34 and 6),
  lng double precision not null check (lng between -75 and -28),
  added_by uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  approved boolean not null default false,
  created_at timestamptz not null default now()
);
create index local_places_geo on public.local_places(lat, lng);
alter table public.local_places enable row level security;
revoke all on public.local_places from anon, authenticated;
grant select on public.local_places to authenticated;
grant all on public.local_places to service_role;
create policy "places own or admin" on public.local_places for select to authenticated using (added_by=auth.uid() or public.is_admin());

create function public.plain_text(p text)
returns text language sql immutable set search_path=''
as $$ select trim(regexp_replace(replace(translate(lower(coalesce(p,'')),'áàâãäéèêëíìîïóòôõöúùûüç','aaaaaeeeeiiiiooooouuuuc'),'&',' e '),'[^a-z0-9]+',' ','g')) $$;

create function public.suggest_place(p_name text, p_detail text, p_lat double precision, p_lng double precision)
returns void language plpgsql security definer set search_path=''
as $$
declare me public.profiles := public.require_active_user(); n text := trim(regexp_replace(coalesce(p_name,''),'[,\s]+',' ','g'));
begin
  if length(n) not between 2 and 80 or public.plain_text(n)='' then raise exception 'Informe o nome do lugar'; end if;
  if p_lat is null or p_lng is null or p_lat not between -34 and 6 or p_lng not between -75 and -28 then raise exception 'Local inválido'; end if;
  perform 1 from public.profiles where id=me.id for update;
  if (select count(*) from public.local_places where added_by=me.id and created_at > now()-interval '1 day') >= 20 then
    raise exception 'Você já marcou muitos lugares hoje'; end if;
  if exists(select 1 from public.local_places x where public.plain_text(x.name)=public.plain_text(n) and (x.approved or x.added_by=me.id)
    and public.straight_km(p_lat,p_lng,x.lat,x.lng) < 0.15) then return; end if;
  insert into public.local_places(name,detail,lat,lng,added_by,approved) values(n,left(coalesce(p_detail,''),200),p_lat,p_lng,me.id,me.role='admin');
end $$;

create function public.search_local_places(p_q text, p_lat double precision, p_lng double precision)
returns table(name text, detail text, lat double precision, lng double precision)
language sql stable security definer set search_path=''
as $$
  select x.name, x.detail, x.lat, x.lng from public.local_places x
  where auth.uid() is not null and (x.approved or x.added_by=auth.uid()) and length(public.plain_text(p_q)) >= 2
    and x.lat between p_lat-0.5 and p_lat+0.5 and x.lng between p_lng-0.5 and p_lng+0.5
    and not exists(select 1 from unnest(string_to_array(public.plain_text(p_q),' ')) w
      where position(w in public.plain_text(x.name||' '||x.detail))=0)
  order by public.straight_km(p_lat,p_lng,x.lat,x.lng) limit 6 $$;

create function public.admin_review_place(p_place uuid, p_approve boolean)
returns void language plpgsql security definer set search_path=''
as $$
begin
  perform public.require_admin();
  if p_approve is null then raise exception 'Decisão obrigatória'; end if;
  if p_approve then update public.local_places set approved=true where id=p_place;
  else delete from public.local_places where id=p_place; end if;
  if not found then raise exception 'Este lugar já foi resolvido'; end if;
end $$;

do $$
declare f record;
begin
  for f in select p.oid::regprocedure sig from pg_proc p where p.pronamespace='public'::regnamespace and p.proname in ('plain_text','suggest_place','search_local_places','admin_review_place')
  loop
    execute format('revoke all on function %s from public, anon', f.sig);
    execute format('grant execute on function %s to authenticated, service_role', f.sig);
  end loop;
end $$;
