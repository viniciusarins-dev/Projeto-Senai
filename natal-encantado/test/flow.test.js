import test, { before, after, beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import { pgStore, mocks, testEnv, invoke, sign, pedido } from './helpers.js'
import orders from '../api/orders.js'
import config from '../api/config.js'
import admin from '../api/admin.js'
import cron from '../api/cron.js'
import mpHook from '../api/webhooks/mercadopago.js'
import { forget } from '../lib/capacidade.js'
import { createServer } from 'node:net'
import hgHook from '../api/webhooks/heygen.js'

let s, m
before(async () => { testEnv(); m = await mocks(); s = await pgStore() })
after(() => m.close())
beforeEach(async () => { testEnv(); forget(); Object.assign(m.st, { heygenMode: 'ok', submits: 0, balance: 100, voice: 4, tts: 0, ttsFail: false }); s.files.clear(); m.st.videos.clear(); await s.db.exec('truncate ne_orders, ne_spend cascade') })

const create = (o) => invoke(orders, { method: 'POST', body: pedido(o) })
const see = (token) => invoke(orders, { headers: { 'x-order-token': token } })
const row = async () => (await s.db.query('select * from ne_orders order by created_at desc limit 1')).rows[0]
const approve = (id, extra = {}) => Object.assign(m.st.payments.get(id), { status: 'approved', ...extra })
const hook = (id, headers = sign(id)) => invoke(mpHook, { method: 'POST', headers, query: { 'data.id': id, type: 'payment' }, body: { type: 'payment', data: { id } } })
const adm = (body) => invoke(admin, { method: 'POST', headers: { authorization: 'Bearer ' + process.env.ADMIN_TOKEN }, body })

test('fluxo completo: pedido → Pix → webhook → vídeo → entrega privada', async () => {
  const c = await create()
  assert.equal(c.status, 201); assert.match(c.body.pix.code, /SIMULACAO/)
  assert.equal(m.st.submits, 0, 'nenhum vídeo antes do pagamento')
  const pid = (await row()).payment_id
  approve(pid)
  assert.equal((await hook(pid)).status, 200)
  assert.equal(m.st.submits, 1); assert.equal((await see(c.body.token)).body.status, 'rendering')
  m.finishVideos()
  await invoke(hgHook, { method: 'POST', body: {} })
  const w = await see(c.body.token), r = await row()
  assert.equal(w.body.status, 'checking'); assert.equal(w.body.video, null, 'cliente não vê antes da conferência')
  assert.ok(Math.abs(Number(r.duration_s) - 36.8) < 0.5, `duração ${r.duration_s}`); assert.equal(Number(r.est_cost_usd), 0.2)
  assert.ok((await adm({ action: 'preview', id: r.id })).body.url)
  await adm({ action: 'deliver', id: r.id })
  const v = await see(c.body.token)
  assert.equal(v.body.status, 'ready'); assert.ok(v.body.video.play); assert.equal(s.files.size, 1)
  assert.equal((await see('x'.repeat(32))).status, 404)
})
test('webhooks repetidos e simultâneos geram um único vídeo', async () => {
  await create(); const pid = (await row()).payment_id; approve(pid)
  await Promise.all(Array.from({ length: 8 }, () => hook(pid)))
  assert.equal(m.st.submits, 1)
  assert.equal((await s.db.query('select count(*)::int n from ne_spend')).rows[0].n, 1)
})
test('webhook sem assinatura válida, pendente, ou com valor menor não libera vídeo', async () => {
  await create(); const pid = (await row()).payment_id
  await hook(pid); assert.equal((await row()).status, 'awaiting_payment')
  approve(pid)
  assert.equal((await hook(pid, sign(pid, 'errada'))).status, 401)
  approve(pid, { transaction_amount: 1 }); await hook(pid)
  assert.equal((await row()).status, 'awaiting_payment')
  process.env.MP_REQUIRE_LIVE = 'true'; approve(pid, { transaction_amount: 19.9 }); await hook(pid)
  assert.equal((await row()).status, 'awaiting_payment', 'pagamento de teste não vale em produção')
  assert.equal(m.st.submits, 0)
})
test('pedido duplicado devolve o mesmo pedido e a mesma cobrança', async () => {
  const [a, b] = await Promise.all([create(), create()])
  assert.equal(a.body.token, b.body.token); assert.equal(a.body.code, b.body.code)
  assert.equal((await s.db.query('select count(*)::int n from ne_orders')).rows[0].n, 1)
})
test('preço vem do servidor e nada sensível vai ao Mercado Pago ou ao título na HeyGen', async () => {
  m.st.bodies.length = 0
  await create({ amount_cents: 1, priceCents: 1 }); const r = await row()
  assert.equal(r.amount_cents, 1990); approve(r.payment_id); await hook(r.payment_id)
  const mp = m.st.bodies.find(([u]) => u === '/v1/payments')[1], hg = m.st.bodies.find(([u]) => u === '/v3/videos')[1]
  assert.equal(mp.transaction_amount, 19.9); assert.match(mp.notification_url, /mercadopago\?source_news=webhooks$/); assert.doesNotMatch(JSON.stringify(mp), /Miguel/); assert.doesNotMatch(hg.title, /Miguel/)
})
test('webhook perdido: a página do pedido confirma o pagamento', async () => {
  const c = await create(); approve((await row()).payment_id)
  assert.equal((await see(c.body.token)).body.paid, true)
})
test('limite 429 tenta de novo sem contar gasto; 500 ambíguo não reenvia', async () => {
  await create(); let pid = (await row()).payment_id; approve(pid)
  m.st.heygenMode = '429'; await hook(pid)
  let r = await row(); assert.equal(r.status, 'queued'); assert.equal(Number(r.est_cost_usd), 0)
  await s.db.exec("update ne_orders set next_attempt_at = now()"); m.st.heygenMode = '500'
  await adm({ action: 'process' }); r = await row()
  assert.equal(r.status, 'needs_attention'); assert.ok(Number(r.est_cost_usd) > 0)
  assert.equal(m.st.submits, 3, 'uma tentativa 429 e duas com a mesma chave de idempotência')
  assert.equal(new Set(m.st.keys.slice(-2)).size, 1)
  const n = m.st.submits; await adm({ action: 'process' }); assert.equal(m.st.submits, n)
  m.st.heygenMode = 'ok'; assert.equal((await adm({ action: 'retry', id: r.id })).status, 200)
  await adm({ action: 'process' }); assert.equal((await row()).status, 'rendering')
})
test('teto diário segura a fila', async () => {
  await create(); process.env.DAILY_BUDGET_USD = '0.3'; const pid = (await row()).payment_id; approve(pid); await hook(pid)
  assert.equal(m.st.submits, 0); assert.equal((await row()).status, 'queued')
})
test('conteúdo sinalizado e REVIEW_ALL esperam aprovação', async () => {
  await create({ tier: 'premium', detail: 'cuida do irmão', message: 'seu burro' }); const pid = (await row()).payment_id; approve(pid); await hook(pid)
  const r = await row(); assert.equal(r.status, 'review'); assert.equal(m.st.submits, 0)
  await adm({ action: 'approve', id: r.id, script: 'Ho, ho, ho! Roteiro corrigido.' }); await adm({ action: 'process' })
  assert.equal(m.st.submits, 1); assert.equal((await row()).script, 'Ho, ho, ho! Roteiro corrigido.')
})
test('atendimento manual: pago à mão + vídeo criado à mão', async () => {
  process.env.MP_ACCESS_TOKEN = ''; process.env.WHATSAPP_NUMBER = '5500000000000'
  const c = await create(); assert.equal(c.status, 201); assert.equal(c.body.pix, null)
  const { id } = await row(); process.env.REVIEW_ALL = 'true'
  assert.equal((await adm({ action: 'mark_paid', id })).body.changed, true); m.st.videos.set('video-manual-1', { status: 'processing' }); m.finishVideos()
  await adm({ action: 'attach_video', id, videoId: 'video-manual-1' })
  assert.equal((await see(c.body.token)).body.status, 'checking'); assert.equal(m.st.submits, 0)
  process.env.WHATSAPP_NUMBER = ''
})
test('reembolso impede entrega; vendas fechadas recusam pedido', async () => {
  await create(); const pid = (await row()).payment_id; approve(pid); await hook(pid)
  approve(pid, { status: 'refunded' }); await hook(pid); m.finishVideos(); await adm({ action: 'process' })
  assert.equal((await row()).status, 'refunded')
  process.env.SALES_OPEN = 'false'; assert.equal((await create({ childName: 'Ana' })).status, 503)
})
test('limite de pedidos por responsável', async () => {
  const names = ['Ana', 'Bia', 'Caio', 'Davi', 'Eva', 'Gil', 'Hugo']
  const st = []; for (const childName of names) st.push((await create({ childName })).status)
  assert.deepEqual(st, [201, 201, 201, 201, 201, 201, 429])
})
test('painel e cron exigem segredo; config pública não vaza chaves', async () => {
  assert.equal((await invoke(admin, {})).status, 401)
  assert.equal((await invoke(cron, { headers: { authorization: 'Bearer x' } })).status, 401)
  const e = process.env.ADMIN_TOKEN; process.env.ADMIN_TOKEN = ''; assert.equal((await invoke(admin, { headers: { authorization: 'Bearer ' } })).status, 401); process.env.ADMIN_TOKEN = e
  const t = JSON.stringify((await invoke(config)).body)
  for (const k of ['TEST-mp-secreto', 'whsec', 'hg-secreto', 'admin-token', 'cron-segredo']) assert.ok(!t.includes(k))
})
test('expurgo apaga dados pessoais e o arquivo', async () => {
  await create(); const pid = (await row()).payment_id; approve(pid); await hook(pid); m.finishVideos(); await adm({ action: 'process' }); await adm({ action: 'deliver', id: (await row()).id })
  await s.db.exec("update ne_orders set completed_at = now() - interval '31 days'")
  const r = await invoke(cron, { headers: { authorization: 'Bearer cron-segredo' } })
  assert.equal(r.body.purged, 1); const o = await row(); assert.equal(o.child_name, '-'); assert.equal(o.email, '-'); assert.equal(o.script, '-')
  assert.equal(s.files.has(`${o.id}.mp4`), false)
})
test('banco: anon não lê tabelas nem chama funções; service_role chama', async () => {
  for (const q of ['select * from ne_orders', 'select ne_admin_list()', "select ne_get_order('x')"]) {
    await assert.rejects(s.db.exec(`set role anon; ${q}`), /permission denied/); await s.db.exec('reset role')
  }
  await s.db.exec('set role service_role; select ne_admin_list(); reset role')
})
test('Premium: preço, roteiro e campos próprios; Encantado ignora campos extras', async () => {
  assert.equal((await create({ tier: 'premium' })).status, 422)
  const p = await create({ tier: 'premium', detail: 'cuida do irmão', message: 'a vovó te ama' })
  assert.equal(p.body.amountCents, 2990); assert.match(p.body.script, /Também me contaram que você cuida do irmão\. A vovó te ama\./)
  const e = await create({ detail: 'cuida do irmão', message: 'a vovó te ama' })
  assert.equal(e.body.amountCents, 1990); assert.doesNotMatch(e.body.script, /irmão|vovó/)
})
test('Pix do Encantado não libera um Premium', async () => {
  await create({ tier: 'premium', detail: 'cuida do irmão' }); const pid = (await row()).payment_id
  approve(pid, { transaction_amount: 19.9 }); await hook(pid); assert.equal((await row()).paid_at, null)
})
test('fala longa demais para antes de gerar vídeo e não conta gasto', async () => {
  m.st.voice = 30; await create(); const pid = (await row()).payment_id; approve(pid); await hook(pid)
  const r = await row(); assert.equal(r.status, 'needs_attention'); assert.equal(m.st.submits, 0); assert.equal(Number(r.est_cost_usd), 0)
})
test('vagas: limite aberto, simultâneo, e saldo da HeyGen', async () => {
  process.env.MAX_OPEN_ORDERS = '2'
  const r = await Promise.all(['Ana', 'Bia', 'Caio', 'Davi'].map((childName, i) => create({ childName, email: `r${i}@exemplo.test` })))
  assert.deepEqual(r.map((x) => x.status).sort(), [201, 201, 409, 409])
  await s.db.exec('truncate ne_orders, ne_spend cascade'); process.env.MAX_OPEN_ORDERS = '50'; m.st.balance = 0.87
  assert.equal((await create()).status, 201); assert.equal((await create({ childName: 'Ana' })).status, 409)
})
test('refazer usa outra chave na HeyGen; avisos simultâneos montam uma vez', async () => {
  await create(); const pid = (await row()).payment_id; approve(pid); await hook(pid); m.finishVideos()
  await Promise.all([1, 2, 3].map(() => invoke(hgHook, { method: 'POST', body: {} })))
  let r = await row(); assert.equal(r.status, 'checking')
  await adm({ action: 'retry', id: r.id, script: r.script }); await adm({ action: 'process' })
  r = await row(); assert.equal(r.status, 'rendering'); assert.equal(new Set(m.st.keys.slice(-2)).size, 2)
})
test('vendas fechadas: público não compra, dono autenticado faz o pedido real', async () => {
  process.env.SALES_OPEN = 'false'; const own = { authorization: 'Bearer ' + process.env.ADMIN_TOKEN }
  assert.equal((await create()).status, 503); assert.equal((await invoke(config, {})).body.pix, false)
  assert.equal((await invoke(orders, { method: 'POST', headers: { authorization: 'Bearer errado' }, body: pedido() })).status, 503)
  assert.equal((await invoke(config, { headers: own })).body.pix, true)
  const r = await invoke(orders, { method: 'POST', headers: own, body: pedido() })
  assert.equal(r.status, 201); assert.ok(r.body.pix.code)
  approve((await row()).payment_id); await hook((await row()).payment_id); assert.equal((await row()).status, 'rendering')
})
test('webhook perdido e cliente fora da página: o cron encontra o Pix e grava', async () => {
  await create(); approve((await row()).payment_id)
  await invoke(cron, { headers: { authorization: 'Bearer ' + process.env.CRON_SECRET } })
  assert.equal((await row()).status, 'rendering'); assert.equal(m.st.submits, 1)
})
test('agendador do banco: aceita só o segredo do Vault', async () => {
  await s.db.exec("delete from vault.decrypted_secrets; insert into vault.decrypted_secrets values ('ne_cron', repeat('k', 48))")
  assert.equal((await invoke(cron, { headers: { authorization: 'Bearer ' + 'k'.repeat(48) } })).status, 200)
  assert.equal((await invoke(cron, { headers: { authorization: 'Bearer ' + 'x'.repeat(48) } })).status, 401)
  assert.equal((await invoke(cron, {})).status, 401)
})
const plansNow = async (headers = {}) => { forget(); return (await invoke(config, { headers })).body.plans }
test('capacidade: saldo ilegível, teto do dia e vídeo em gravação impedem Pix novo', async () => {
  m.st.balance = null
  assert.equal((await create()).status, 503); assert.equal(m.st.payments.size && (await s.db.query('select 1 from ne_orders')).rows.length, 0)
  assert.deepEqual(await plansNow(), { encantado: 'full', premium: 'full' })
  m.st.balance = 100; process.env.DAILY_BUDGET_USD = '1'
  assert.deepEqual(await plansNow(), { encantado: 'open', premium: 'full' })
  assert.equal((await create()).status, 201); assert.equal((await create({ childName: 'Ana' })).status, 409, 'teto já reservado')
  process.env.DAILY_BUDGET_USD = '20'; m.st.balance = 1.2
  const pid = (await row()).payment_id; approve(pid); await hook(pid); assert.equal((await row()).status, 'rendering')
  assert.equal((await create({ childName: 'Bia' })).status, 409, 'saldo ainda não debitado pela HeyGen')
  assert.equal((await plansNow()).encantado, 'full')
})
test('Pix vence antes da reserva; vencido não é reaproveitado e volta à conferência de vagas', async () => {
  m.st.bodies.length = 0; const a = await create(), exp = new Date(m.st.bodies.find(([u]) => u === '/v1/payments')[1].date_of_expiration) - Date.now()
  assert.ok(exp > 30 * 60e3 && exp < 40 * 60e3)
  await s.db.exec("update ne_orders set payment_expires_at = now() - interval '1 second'")
  const v = (await see(a.body.token)).body; assert.equal(v.expired, true); assert.equal(v.pix, null)
  m.st.balance = 0.1; assert.equal((await create()).status, 409)
  m.st.balance = 100; const b = await create(); assert.equal(b.status, 201); assert.notEqual(b.body.code, a.body.code)
})
test('Premium fechado: público recebe aviso, dono autenticado valida', async () => {
  process.env.PREMIUM_OPEN = 'false'; const own = { authorization: 'Bearer ' + process.env.ADMIN_TOKEN }, body = pedido({ tier: 'premium', detail: 'cuida do irmão' })
  assert.equal((await create(body)).status, 409); assert.equal((await plansNow()).premium, 'soon'); assert.equal((await invoke(config)).body.premium, false)
  assert.equal((await plansNow(own)).premium, 'open'); assert.equal((await invoke(orders, { method: 'POST', headers: own, body })).status, 201)
})
test('e-mail: avisa o dono na conferência e o cliente na entrega, uma vez, sem nome da criança', async () => {
  const mails = []
  const srv = createServer((c) => { let data = null, buf = ''; c.write('220 x\r\n'); c.on('error', () => {})
    c.on('data', (d) => { buf += d; let i; while ((i = buf.indexOf('\r\n')) >= 0) { const l = buf.slice(0, i); buf = buf.slice(i + 2)
      if (data !== null) { if (l === '.') { mails.push(data); data = null; c.write('250 ok\r\n') } else data += l + '\n'; continue }
      if (/^EHLO/.test(l)) c.write('250-x\r\n250 AUTH PLAIN\r\n'); else if (/^AUTH/.test(l)) c.write('235 ok\r\n'); else if (l === 'DATA') { data = ''; c.write('354 go\r\n') } else if (l === 'QUIT') c.end('221 x\r\n'); else c.write('250 ok\r\n') } }) })
  await new Promise((ok) => srv.listen(0, '127.0.0.1', ok))
  Object.assign(process.env, { GMAIL_USER: 'dono@exemplo.test', GMAIL_APP_PASSWORD: 'abcd efgh', SMTP_URL: `smtp://127.0.0.1:${srv.address().port}?ignoreTLS=true` })
  try {
    await create(); const pid = (await row()).payment_id; approve(pid); await hook(pid); m.finishVideos(); await adm({ action: 'process' })
    assert.equal(mails.length, 1); assert.match(mails[0], /To: dono@/)
    const { id } = await row(); await adm({ action: 'deliver', id }); await adm({ action: 'deliver', id })
    assert.equal(mails.length, 2); assert.match(mails[1], /To: resp@exemplo\.test/); assert.ok((await row()).emailed_at)
    for (const x of mails) assert.doesNotMatch(x, /Miguel/)
  } finally { srv.close(); delete process.env.SMTP_URL }
})
test('aviso assinado sobre pagamento inexistente é ignorado sem erro', async () => {
  const r = await hook('123456'); assert.equal(r.status, 200); assert.ok(r.body.ignored); assert.equal(m.st.submits, 0)
})
