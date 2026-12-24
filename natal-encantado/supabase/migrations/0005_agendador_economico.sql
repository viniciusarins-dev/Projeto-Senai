-- Só no Supabase. O agendador chama o site apenas quando há Pix pendente ou vídeo em produção.
create or replace function ne_has_work() returns boolean language sql stable set search_path = public as $$
  select exists (select 1 from ne_orders where status in ('queued','submitting','rendering')) or jsonb_array_length(ne_unpaid()) > 0 $$;
revoke all on function ne_has_work() from public, anon, authenticated;
select cron.schedule('natal-encantado', '* * * * *', $job$
  select net.http_post(url := 'https://natal-encantado-eight.vercel.app/api/cron', body := '{}'::jsonb, timeout_milliseconds := 20000,
    headers := jsonb_build_object('content-type', 'application/json', 'authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'ne_cron')))
  where public.ne_has_work()
$job$);
