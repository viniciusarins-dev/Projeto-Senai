-- Capacidade real de produção. Só há Pix novo se saldo, teto do dia e vagas cobrirem também
-- tudo o que já foi vendido ou está sendo pago.
create function ne_capacity(p_balance numeric, p_budget numeric, p_max_open int, p_max_day int) returns jsonb
language plpgsql stable set search_path = public as $$
declare n_open int; n_day int; sold numeric; unsent numeric; spent numeric;
begin
  -- 'submitting' e 'rendering' contam no saldo porque a HeyGen pode cobrar só no fim;
  -- no teto do dia não contam, porque já estão em ne_spend.
  select count(*), count(*) filter (where status = 'awaiting_payment'),
      coalesce(sum(quote_usd) filter (where status <> 'checking'), 0),
      coalesce(sum(quote_usd) filter (where status in ('awaiting_payment','review','queued','needs_attention')), 0)
    into n_open, n_day, sold, unsent
    from ne_orders where status in ('review','queued','submitting','rendering','checking','needs_attention')
      or (status = 'awaiting_payment' and created_at > now() - interval '40 minutes');
  select n_day + count(*) into n_day from ne_orders where paid_at > now() - interval '24 hours';
  select coalesce(sum(usd), 0) into spent from ne_spend
    where created_at >= date_trunc('day', now() at time zone 'America/Sao_Paulo') at time zone 'America/Sao_Paulo';
  return jsonb_build_object('slots', greatest(least(p_max_open - n_open, p_max_day - n_day), 0),
    'usd', greatest(least(coalesce(p_balance, 1e9) - sold, coalesce(p_budget, 1e9) - spent - unsent), 0));
end $$;

create or replace function ne_create_order(p jsonb) returns jsonb language plpgsql set search_path = public as $$
declare o ne_orders; cap jsonb;
begin
  -- Serializa por responsável, para que o limite e a deduplicação valham sob concorrência.
  perform pg_advisory_xact_lock(hashtext(p->>'email'));
  -- Pix vencido, ou reserva vencida: o pedido novo passa de novo pela conferência de capacidade.
  update ne_orders set status = 'cancelled', updated_at = now()
    where dedupe_key = p->>'dedupe_key' and status = 'awaiting_payment'
      and (payment_expires_at < now() or created_at < now() - interval '40 minutes');
  select * into o from ne_orders where dedupe_key = p->>'dedupe_key'
    and status in ('awaiting_payment','review','queued','submitting','rendering','checking');
  if found then return to_jsonb(o) || '{"duplicate":true}'; end if;
  -- Um pedido por vez avalia a capacidade.
  perform pg_advisory_xact_lock(724126);
  cap := ne_capacity((p->>'balance_usd')::numeric, (p->>'budget_usd')::numeric, (p->>'max_open')::int, (p->>'max_day')::int);
  if (cap->>'slots')::int < 1 or (cap->>'usd')::numeric < (p->>'quote_usd')::numeric then
    return '{"error":"sold_out"}';
  end if;
  if (select count(*) from ne_orders where created_at > now() - interval '1 hour'
        and (email = p->>'email' or ip_hash = p->>'ip_hash') and paid_at is null) >= 6 then
    return '{"error":"rate_limited"}';
  end if;
  insert into ne_orders (token, dedupe_key, tier, quote_usd, child_name, pronunciation, achievement, detail, message, email, script, flagged, ip_hash, amount_cents)
  values (p->>'token', p->>'dedupe_key', p->>'tier', (p->>'quote_usd')::numeric, p->>'child_name', p->>'pronunciation', p->>'achievement', p->>'detail', p->>'message',
          p->>'email', p->>'script', (p->>'flagged')::boolean, p->>'ip_hash', (p->>'amount_cents')::int)
  returning * into o;
  return to_jsonb(o) || '{"duplicate":false}';
end $$;

revoke all on function ne_capacity(numeric, numeric, int, int) from public;
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    revoke all on function ne_capacity(numeric, numeric, int, int) from anon, authenticated;
    grant execute on function ne_capacity(numeric, numeric, int, int) to service_role;
  end if;
end $$;
