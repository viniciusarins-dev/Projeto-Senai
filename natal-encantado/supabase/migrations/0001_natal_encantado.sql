-- Natal Encantado: pedidos, fila e idempotência.
-- Tudo passa por funções chamadas com a service role; anon/authenticated não têm acesso.
create table ne_orders (
  id uuid primary key default gen_random_uuid(),
  code text not null unique default upper(substr(md5(gen_random_uuid()::text), 1, 8)),
  token text not null unique,
  dedupe_key text not null,
  status text not null default 'awaiting_payment' check (status in
    ('awaiting_payment','review','queued','submitting','rendering','checking','ready','needs_attention','cancelled','refunded')),
  tier text not null default 'encantado' check (tier in ('encantado','premium')),
  child_name text not null,
  pronunciation text,
  achievement text not null,
  detail text,
  message text,
  email text not null,
  script text not null,
  flagged boolean not null default false,
  ip_hash text,
  amount_cents int not null check (amount_cents > 0),
  payment_id text unique,
  payment_qr text,
  payment_qr_image text,
  payment_expires_at timestamptz,
  paid_at timestamptz,
  paid_manually boolean not null default false,
  provider_video_id text unique,
  attempts int not null default 0,
  sends int not null default 0,
  locked_until timestamptz,
  quote_usd numeric(10,4) not null default 0,
  next_attempt_at timestamptz not null default now(),
  submitted_at timestamptz,
  completed_at timestamptz,
  est_cost_usd numeric(10,4) not null default 0,
  duration_s numeric(8,2),
  video_path text,
  emailed_at timestamptz,
  last_error text,
  purged_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
-- Impede dois pedidos abertos idênticos (mesmo responsável + mesmo conteúdo).
create unique index ne_orders_open_dedupe on ne_orders (dedupe_key)
  where status in ('awaiting_payment','review','queued','submitting','rendering','checking');
create index ne_orders_queue on ne_orders (next_attempt_at) where status = 'queued';
create index ne_orders_created on ne_orders (created_at desc);

-- Cada envio ao provedor gera custo; o teto diário soma daqui, inclusive tentativas refeitas.
create table ne_spend (
  id bigint generated always as identity primary key,
  order_id uuid not null references ne_orders(id),
  usd numeric(10,4) not null,
  created_at timestamptz not null default now()
);
create index ne_spend_created on ne_spend (created_at);
create index ne_spend_order on ne_spend (order_id);

alter table ne_orders enable row level security;
alter table ne_spend enable row level security;
revoke all on ne_orders, ne_spend from public;

create function ne_create_order(p jsonb) returns jsonb language plpgsql set search_path = public as $$
declare o ne_orders; n_open int; reserved numeric;
begin
  -- Serializa por responsável, para que o limite e a deduplicação valham sob concorrência.
  perform pg_advisory_xact_lock(hashtext(p->>'email'));
  update ne_orders set status = 'cancelled', updated_at = now()
    where dedupe_key = p->>'dedupe_key' and status = 'awaiting_payment'
      and created_at < now() - interval '24 hours';
  select * into o from ne_orders where dedupe_key = p->>'dedupe_key'
    and status in ('awaiting_payment','review','queued','submitting','rendering','checking');
  if found then return to_jsonb(o) || '{"duplicate":true}'; end if;
  -- Vagas: conta pagos por entregar e quem está pagando agora. Um pedido por vez avalia o limite.
  perform pg_advisory_xact_lock(724126);
  select count(*), coalesce(sum(quote_usd) filter (where status in ('awaiting_payment','review','queued')), 0) into n_open, reserved
    from ne_orders where status in ('review','queued','submitting','rendering','checking','needs_attention')
      or (status = 'awaiting_payment' and created_at > now() - interval '40 minutes');
  if n_open >= (p->>'max_open')::int
     or (select count(*) from ne_orders where paid_at > now() - interval '24 hours') >= (p->>'max_day')::int
     or reserved + (p->>'quote_usd')::numeric > coalesce((p->>'balance_usd')::numeric, 1e9) then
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

create function ne_get_order(p_token text) returns jsonb language sql stable set search_path = public as $$
  select to_jsonb(o) from ne_orders o where token = p_token $$;
create function ne_get_order_by_id(p_id uuid) returns jsonb language sql stable set search_path = public as $$
  select to_jsonb(o) from ne_orders o where id = p_id $$;

create function ne_attach_payment(p_id uuid, p_payment_id text, p_qr text, p_qr_image text, p_expires timestamptz)
returns jsonb language sql set search_path = public as $$
  update ne_orders o set payment_id = p_payment_id, payment_qr = p_qr, payment_qr_image = p_qr_image,
    payment_expires_at = p_expires, updated_at = now()
  where id = p_id and status = 'awaiting_payment' returning to_jsonb(o) $$;

-- Idempotente: só a primeira confirmação válida muda o estado. Aceita pedido cancelado por
-- expiração, porque um Pix pago nunca pode ser ignorado.
create function ne_confirm_payment(p_id uuid, p_payment_id text, p_amount int, p_review_all boolean, p_manual boolean)
returns jsonb language plpgsql set search_path = public as $$
declare o ne_orders;
begin
  update ne_orders set status = case when p_review_all or flagged then 'review' else 'queued' end,
    payment_id = coalesce(p_payment_id, payment_id), paid_at = now(), paid_manually = p_manual,
    next_attempt_at = now(), updated_at = now()
  where id = p_id and paid_at is null and status in ('awaiting_payment','cancelled') and p_amount >= amount_cents
  returning * into o;
  return jsonb_build_object('changed', found, 'status', o.status);
end $$;

create function ne_mark_refunded(p_id uuid) returns jsonb language sql set search_path = public as $$
  update ne_orders o set status = 'refunded', updated_at = now()
  where id = p_id and paid_at is not null and status <> 'refunded' returning to_jsonb(o) $$;

-- Reserva UM pedido e o respectivo gasto na mesma transação.
create function ne_claim_job(p_budget numeric) returns jsonb
language plpgsql set search_path = public as $$
declare o ne_orders; est numeric; spent numeric;
begin
  perform pg_advisory_xact_lock(724125);
  -- Envio interrompido no meio: não se sabe se o provedor cobrou, então não reenvia sozinho.
  update ne_orders set status = 'needs_attention', updated_at = now(),
    last_error = 'Envio interrompido. Confira na HeyGen se o vídeo existe antes de reenviar.'
    where status = 'submitting' and updated_at < now() - interval '5 minutes';
  select * into o from ne_orders where status = 'queued' and next_attempt_at <= now()
    order by paid_at limit 1 for update skip locked;
  if not found then return null; end if;
  est := o.quote_usd;
  select coalesce(sum(usd), 0) into spent from ne_spend
    where created_at >= date_trunc('day', now() at time zone 'America/Sao_Paulo') at time zone 'America/Sao_Paulo';
  if spent + est > p_budget then return jsonb_build_object('budget_exceeded', true, 'spent', spent); end if;
  insert into ne_spend (order_id, usd) values (o.id, est);
  update ne_orders set status = 'submitting', attempts = attempts + 1, sends = sends + 1, est_cost_usd = est_cost_usd + est,
    updated_at = now() where id = o.id returning * into o;
  return to_jsonb(o);
end $$;

create function ne_submitted(p_id uuid, p_video_id text) returns void language sql set search_path = public as $$
  update ne_orders set status = 'rendering', provider_video_id = p_video_id, submitted_at = now(),
    last_error = null, updated_at = now()
  where id = p_id and status in ('submitting','review','queued','needs_attention') and paid_at is not null $$;

create function ne_fail_job(p_id uuid, p_error text, p_retry boolean, p_charged boolean) returns text
language plpgsql set search_path = public as $$
declare s text; refund numeric := 0;
begin
  if not p_charged then
    delete from ne_spend where id = (select max(id) from ne_spend where order_id = p_id) returning usd into refund;
  end if;
  update ne_orders set
    status = case when p_retry and attempts < 3 then 'queued' else 'needs_attention' end,
    next_attempt_at = now() + interval '1 minute' * power(3, attempts),
    est_cost_usd = est_cost_usd - coalesce(refund, 0),
    provider_video_id = null, last_error = left(p_error, 500), updated_at = now()
  where id = p_id and status in ('submitting','rendering') returning status into s;
  return s;
end $$;

create function ne_complete(p_id uuid, p_path text, p_duration numeric) returns boolean
language plpgsql set search_path = public as $$
begin
  update ne_orders set status = 'checking', video_path = p_path, duration_s = p_duration,
    locked_until = null, last_error = null, updated_at = now()
  where id = p_id and status = 'rendering';
  return found;
end $$;

-- Depois da voz pronta a duração é conhecida: troca a reserva pelo custo previsto real.
create function ne_set_cost(p_id uuid, p_usd numeric) returns void language plpgsql set search_path = public as $$
declare old numeric; sid bigint;
begin
  select id, usd into sid, old from ne_spend where order_id = p_id order by id desc limit 1;
  update ne_spend set usd = p_usd where id = sid;
  update ne_orders set est_cost_usd = est_cost_usd - coalesce(old, 0) + p_usd where id = p_id;
end $$;
-- Só um processo monta cada vídeo; a trava expira se ele morrer.
create function ne_lock_render(p_id uuid) returns boolean language plpgsql set search_path = public as $$
begin
  update ne_orders set locked_until = now() + interval '6 minutes'
    where id = p_id and status = 'rendering' and (locked_until is null or locked_until < now());
  return found;
end $$;
create function ne_render_error(p_id uuid, p_error text) returns void language sql set search_path = public as $$
  update ne_orders set locked_until = now() + interval '30 seconds', last_error = left(p_error, 500) where id = p_id and status = 'rendering' $$;

create function ne_rendering() returns jsonb language sql stable set search_path = public as $$
  select coalesce(jsonb_agg(to_jsonb(o)), '[]') from
    (select * from ne_orders where status = 'rendering' and (locked_until is null or locked_until < now()) order by submitted_at limit 20) o $$;

-- Reserva o envio do e-mail para que ele saia no máximo uma vez.
create function ne_claim_email(p_id uuid) returns boolean language plpgsql set search_path = public as $$
begin
  update ne_orders set emailed_at = now() where id = p_id and emailed_at is null and status = 'ready';
  return found;
end $$;
create function ne_release_email(p_id uuid) returns void language sql set search_path = public as $$
  update ne_orders set emailed_at = null where id = p_id $$;

create function ne_admin_list() returns jsonb language sql stable set search_path = public as $$
  select jsonb_build_object(
    'orders', coalesce((select jsonb_agg(to_jsonb(o) - 'token' - 'payment_qr' - 'payment_qr_image' - 'ip_hash' - 'dedupe_key')
      from (select * from ne_orders order by created_at desc limit 200) o), '[]'),
    'paid', (select count(*) from ne_orders where paid_at is not null and status <> 'refunded'),
    'revenue_cents', (select coalesce(sum(amount_cents),0) from ne_orders where paid_at is not null and status <> 'refunded'),
    'spend_usd', (select coalesce(sum(usd),0) from ne_spend),
    'avg_minutes', (select round(avg(extract(epoch from completed_at - paid_at) / 60)::numeric, 1) from ne_orders where completed_at is not null)) $$;

create function ne_admin_action(p_id uuid, p_action text, p_script text) returns boolean
language plpgsql set search_path = public as $$
begin
  if p_action = 'approve' then
    update ne_orders set status = 'queued', script = coalesce(nullif(p_script,''), script), next_attempt_at = now(), updated_at = now()
      where id = p_id and status = 'review';
  elsif p_action = 'retry' then
    update ne_orders set status = 'queued', script = coalesce(nullif(p_script,''), script), attempts = 0,
      provider_video_id = null, next_attempt_at = now(), updated_at = now()
      where id = p_id and status in ('needs_attention','checking') and paid_at is not null;
  elsif p_action = 'deliver' then
    update ne_orders set status = 'ready', completed_at = now(), updated_at = now() where id = p_id and status = 'checking' and video_path is not null;
  elsif p_action = 'cancel' then
    update ne_orders set status = 'cancelled', updated_at = now()
      where id = p_id and status = 'awaiting_payment';
  else return false; end if;
  return found;
end $$;

-- LGPD: 30 dias após a entrega (ou 2 dias sem pagamento) apaga os dados pessoais.
-- Devolve os arquivos a remover do storage; a linha contábil fica anonimizada.
create function ne_purge_candidates() returns jsonb language sql stable set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', id, 'video_path', video_path)), '[]') from
    (select id, video_path from ne_orders where purged_at is null and (
      (paid_at is null and created_at < now() - interval '2 days') or
      (status in ('ready','refunded') and coalesce(completed_at, updated_at) < now() - interval '30 days')) limit 100) x $$;
create function ne_purge(p_id uuid) returns void language sql set search_path = public as $$
  update ne_orders set child_name = '-', pronunciation = null, achievement = '-', detail = null, message = null, email = '-',
    script = '-', ip_hash = null, video_path = null, payment_qr = null, payment_qr_image = null,
    dedupe_key = id::text, token = gen_random_uuid()::text, purged_at = now(),
    status = case when paid_at is null then 'cancelled' else status end
  where id = p_id $$;

do $$ declare f record; begin
  for f in select oid::regprocedure as sig from pg_proc where proname like 'ne\_%' and pronamespace = 'public'::regnamespace loop
    execute format('revoke all on function %s from public', f.sig);
    if exists (select 1 from pg_roles where rolname = 'service_role') then
      execute format('revoke all on function %s from anon, authenticated', f.sig);
      execute format('grant execute on function %s to service_role', f.sig);
    end if;
  end loop;
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    revoke all on ne_orders, ne_spend from anon, authenticated;
    grant select, insert, update, delete on ne_orders, ne_spend to service_role;
  end if;
  if exists (select 1 from pg_namespace where nspname = 'storage') then
    insert into storage.buckets (id, name, public) values ('ne-videos', 'ne-videos', false) on conflict do nothing;
  end if;
end $$;
