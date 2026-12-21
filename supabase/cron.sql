-- Rode uma vez no SQL Editor, DEPOIS de publicar as Edge Functions. Troque só a URL.
create extension if not exists pg_cron;
create extension if not exists pg_net with schema extensions;
select vault.create_secret('https://SEU-PROJETO.supabase.co','fornos_project_url');
select vault.create_secret(encode(extensions.gen_random_bytes(32),'hex'),'fornos_cron_secret');

select cron.schedule('fornos-expirar-corridas','* * * * *','select public.expire_stale_rides()');
select cron.schedule('fornos-pix-worker','* * * * *',$job$
  select net.http_post(
    url := (select decrypted_secret from vault.decrypted_secrets where name='fornos_project_url')||'/functions/v1/pix-worker',
    headers := jsonb_build_object('Content-Type','application/json','x-cron-secret',
      (select decrypted_secret from vault.decrypted_secrets where name='fornos_cron_secret')),
    body := '{}'::jsonb, timeout_milliseconds := 50000)
$job$);
select cron.schedule('fornos-apagar-trajetos','17 6 * * *','select public.purge_old_tracks()');

-- Lista de lugares: o GitHub refaz no dia 1 e o banco busca no dia 2.
select cron.schedule('fornos-lugares-baixar','20 9 2 * *',$j$ select net.http_get('https://raw.githubusercontent.com/oiinunber-commits/Fornos-go/dados/lugares.json', timeout_milliseconds := 60000), net.http_get('https://raw.githubusercontent.com/oiinunber-commits/Fornos-go/dados/ruas.json', timeout_milliseconds := 60000) $j$);
select cron.schedule('fornos-lugares-gravar','25 9 2 * *',$j$ select public.import_city(
  (select content::jsonb from net._http_response where status_code=200 and content like '[{"i":%"q":%' order by id desc limit 1),
  (select content::jsonb from net._http_response where status_code=200 and content like '[{"i":"ibge-%"c":[%' and content not like '%"q":%' order by id desc limit 1)) $j$);
