-- Só no Supabase. O agendador passa a chamar o novo endereço e apenas quando há o que fazer,
-- porque cada chamada consome a cota gratuita da hospedagem.
create or replace function ne_has_work() returns boolean language sql stable set search_path = public as $$
  select exists (select 1 from ne_orders where status in ('queued','submitting','rendering')) or jsonb_array_length(ne_unpaid()) > 0 $$;
revoke all on function ne_has_work() from public, anon, authenticated;
select cron.schedule('natal-encantado', '* * * * *', $job$
  select net.http_post(url := '__SITE__/api/cron', body := '{}'::jsonb, timeout_milliseconds := 20000,
    headers := jsonb_build_object('content-type', 'application/json', 'authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'ne_cron')))
  where public.ne_has_work()
$job$);
