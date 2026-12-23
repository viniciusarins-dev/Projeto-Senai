-- Rede de segurança: a cada minuto o servidor confere Pix sem aviso e vídeos parados.
create function ne_unpaid() returns jsonb language sql stable set search_path = public as $$
  select coalesce(jsonb_agg(payment_id), '[]') from (select payment_id from ne_orders
    where paid_at is null and payment_id is not null and created_at > now() - interval '25 hours'
      -- recentes sempre; os antigos, a cada 15 minutos
      and (created_at > now() - interval '1 hour' or extract(minute from now())::int % 15 = 0)
    order by created_at desc limit 20) x $$;

-- O segredo do agendador nasce e fica no Vault do banco (ver 0003); nunca é copiado para fora.
create function ne_cron_ok(p_secret text) returns boolean language plpgsql stable security definer set search_path = '' as $$
begin
  return exists (select 1 from vault.decrypted_secrets where name = 'ne_cron' and length(p_secret) >= 32 and decrypted_secret = p_secret);
end $$;

revoke all on function ne_unpaid(), ne_cron_ok(text) from public;
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    revoke all on function ne_unpaid(), ne_cron_ok(text) from anon, authenticated;
    grant execute on function ne_unpaid(), ne_cron_ok(text) to service_role;
  end if;
end $$;
