-- O segredo do agendador fica só no Vault. O pix-worker pergunta ao banco se ele confere.
create or replace function public.valid_cron_secret(p_secret text)
returns boolean language sql stable security definer set search_path=''
as $$ select coalesce(length(p_secret) >= 32 and exists(
  select 1 from vault.decrypted_secrets where name='fornos_cron_secret'
    and extensions.digest(decrypted_secret,'sha256') = extensions.digest(p_secret,'sha256')), false) $$;
revoke all on function public.valid_cron_secret(text) from public, anon, authenticated;
grant execute on function public.valid_cron_secret(text) to service_role;
