-- Só no Supabase. Se o endereço do site mudar, rode de novo o cron.schedule com a URL nova.
create extension if not exists pg_cron;
create extension if not exists pg_net;
do $$ begin
  if not exists (select 1 from vault.secrets where name = 'ne_cron') then
    perform vault.create_secret(encode(extensions.gen_random_bytes(32), 'hex'), 'ne_cron', 'Autoriza o agendador do Natal Encantado');
  end if;
end $$;
select cron.schedule('natal-encantado', '* * * * *', $job$
  select net.http_post(url := 'https://natal-encantado-eight.vercel.app/api/cron', body := '{}'::jsonb, timeout_milliseconds := 20000,
    headers := jsonb_build_object('content-type', 'application/json', 'authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'ne_cron')))
$job$);
select cron.schedule('natal-encantado-limpeza', '30 6 * * *', $job$ delete from cron.job_run_details where end_time < now() - interval '2 days' $job$);
