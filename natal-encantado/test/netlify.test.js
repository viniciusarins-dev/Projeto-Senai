import test, { before, after, beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { pgStore, mocks, testEnv, sign, pedido } from './helpers.js'
import { forget } from '../lib/capacidade.js'
import api from '../netlify/functions/api.mjs'
import tarefa from '../netlify/functions/tarefa-background.mjs'

// Servidor mínimo no lugar do Netlify: /api/* na função comum; segundo plano devolve 202 e roda depois.
let s, m, srv, base, bg = []
before(async () => {
  testEnv(); m = await mocks(); s = await pgStore()
  srv = createServer(async (req, res) => {
    let b = ''; for await (const d of req) b += d
    const r = new Request(base + req.url, { method: req.method, headers: req.headers, body: b || undefined })
    if (req.url.startsWith('/.netlify/')) { bg.push(tarefa(r)); res.writeHead(202); return res.end() }
    const o = await api(r, { ip: '203.0.113.9' }); res.writeHead(o.status, Object.fromEntries(o.headers)); res.end(await o.text())
  })
  await new Promise((ok) => srv.listen(0, '127.0.0.1', ok)); base = `http://127.0.0.1:${srv.address().port}`
})
after(() => { srv.close(); m.close(); delete process.env.NE_HOST })
beforeEach(async () => { testEnv(); process.env.NE_HOST = 'netlify'; forget(); bg = []; m.st.balance = 100; await s.db.exec('truncate ne_orders, ne_spend cascade') })
const settle = async () => { while (bg.length) await bg.shift() }
const post = (p, body, headers = {}) => fetch(base + p, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body) })
const row = async () => (await s.db.query('select * from ne_orders limit 1')).rows[0]
const adm = { authorization: 'Bearer admin-token-de-teste-1234567890' }

test('Netlify: pedido, webhook assinado, gravação e montagem em segundo plano, entrega', async () => {
  const c = await post('/api/orders', pedido()); assert.equal(c.status, 201); assert.equal(c.headers.get('cache-control'), 'no-store')
  const { token } = await c.json(), pid = (await row()).payment_id
  m.st.payments.get(pid).status = 'approved'
  const hook = (h) => post(`/api/webhooks/mercadopago?data.id=${pid}&type=payment&source_news=webhooks`, { type: 'payment', data: { id: pid } }, h)
  assert.equal((await hook(sign(pid, 'errada'))).status, 401); assert.equal(bg.length, 0)
  assert.equal((await hook(sign(pid))).status, 200); assert.equal((await hook(sign(pid))).status, 200)
  assert.equal(bg.length, 1, 'aviso repetido não abre outra tarefa'); await settle(); assert.equal((await row()).status, 'rendering')
  m.finishVideos(); assert.equal((await post('/api/webhooks/heygen', {})).status, 200); await settle()
  const o = await row(); assert.equal(o.status, 'checking')
  await post('/api/admin', { action: 'deliver', id: o.id }, adm)
  const v = await (await fetch(base + '/api/orders', { headers: { 'x-order-token': token } })).json(); assert.equal(v.status, 'ready'); assert.ok(v.video.play)
})
test('Netlify: segundo plano exige segredo; rota desconhecida é 404; corpo inválido não derruba', async () => {
  await post('/api/orders', pedido()); m.st.payments.get((await row()).payment_id).status = 'approved'
  await tarefa(new Request(base + '/x', { method: 'POST', body: '{"task":"cron"}', headers: { authorization: 'Bearer x' } })); assert.equal((await row()).status, 'awaiting_payment')
  await tarefa(new Request(base + '/x', { method: 'POST', body: '{"task":"cron"}', headers: { authorization: 'Bearer cron-segredo' } })); assert.equal((await row()).status, 'rendering')
  assert.equal((await fetch(base + '/api/constructor')).status, 404)
  assert.equal((await fetch(base + '/api/orders', { method: 'POST', body: '{' })).status, 422)
  assert.equal((await fetch(base + '/api/admin')).status, 401)
})
test('cabeçalhos de segurança iguais nas duas hospedagens', () => {
  const toml = readFileSync(new URL('../netlify.toml', import.meta.url), 'utf8')
  for (const h of JSON.parse(readFileSync(new URL('../vercel.json', import.meta.url))).headers) for (const x of h.headers) assert.ok(toml.includes(`${x.key} = ${JSON.stringify(x.value)}`), x.key)
})
