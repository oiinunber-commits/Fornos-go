-- Imita, num Postgres comum, só o que o Supabase traz pronto. NÃO rode em produção.
do $$ begin
  if not exists(select 1 from pg_roles where rolname='anon') then
    create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
  end if;
end $$;
create schema auth; create schema storage; create schema extensions; create schema vault;
create extension pgcrypto with schema extensions;
create table auth.users(id uuid primary key default gen_random_uuid(), email text, raw_user_meta_data jsonb default '{}');
create function auth.uid() returns uuid language sql stable as
  $$ select nullif(nullif(current_setting('request.jwt.claims',true),'')::jsonb->>'sub','')::uuid $$;
create table storage.buckets(id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
create table storage.objects(id uuid primary key default gen_random_uuid(), bucket_id text, name text, unique(bucket_id,name));
alter table storage.objects enable row level security;
create function storage.foldername(name text) returns text[] language sql immutable as
  $$ select (string_to_array(name,'/'))[1:array_length(string_to_array(name,'/'),1)-1] $$;
create table vault.decrypted_secrets(name text, decrypted_secret text);
create publication supabase_realtime;
grant usage on schema public, auth, storage to anon, authenticated, service_role;
grant all on storage.objects, storage.buckets to anon, authenticated, service_role;
-- o Supabase libera tudo em public por padrão; é isso que a migração precisa fechar
alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
alter default privileges in schema public grant all on functions to anon, authenticated, service_role;
alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;

-- exclusão da conta (0015)
alter table auth.users add column if not exists phone text, add column if not exists encrypted_password text, add column if not exists raw_app_meta_data jsonb, add column if not exists banned_until timestamptz;
create table if not exists auth.identities(id uuid primary key default gen_random_uuid(), user_id uuid);
create table if not exists auth.sessions(id uuid primary key default gen_random_uuid(), user_id uuid);
create table if not exists public.food_stores(owner_id uuid);
create table if not exists public.food_couriers(user_id uuid);
