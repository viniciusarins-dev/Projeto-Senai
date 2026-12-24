import test from 'node:test'
import assert from 'node:assert/strict'
import { createHmac, createHash } from 'node:crypto'
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'

test('cofre: só abre com a chave, só repassa rotas permitidas e confere a assinatura', async () => {
  const env = { HEYGEN_API_KEY: 'hg', MP_ACCESS_TOKEN: 'APP_USR-x', MP_WEBHOOK_SECRET: 'whsec', SUPABASE_URL: 'https://db.test', SUPABASE_SERVICE_ROLE_KEY: 'srv' }
  let fn; const calls = [], real = globalThis.fetch
  globalThis.Deno = { env: { get: (k) => env[k] }, serve: (f) => (fn = f) }
  globalThis.fetch = async (u, i) => { calls.push([u, i]); return new Response('{"a":1}', { status: 201 }) }
  try {
    const src = readFileSync(new URL('../supabase/functions/cofre/index.ts', import.meta.url), 'utf8').replace(/KEY_SHA256 = '\w+'/, `KEY_SHA256 = '${createHash('sha256').update('k').digest('hex')}'`)
    const f = join(mkdtempSync(join(tmpdir(), 'cofre-')), 'i.mjs'); writeFileSync(f, src); await import(pathToFileURL(f))
    const go = (path, method = 'GET', body, key = 'k', h = {}) => fn(new Request('https://x.test/cofre' + path, { method, headers: { 'x-cofre-key': key, ...h }, body }))
    for (const k of ['', 'errada']) assert.equal((await go('/heygen/v3/users/me', 'GET', undefined, k)).status, 401)
    for (const [p, m] of [['/heygen/v3/avatars', 'GET'], ['/mp/v1/payments/1/refunds', 'POST'], ['/mp/v1/payments/1', 'PUT'], ['/db/rest/v1/ne_orders', 'POST'], ['/db/rest/v1/rpc/outra', 'POST'], ['/db/storage/v1/object/sign/outro/a.mp4', 'POST']])
      assert.equal((await go(p, m, m === 'GET' ? undefined : '{}')).status, 404, p)
    assert.equal(calls.length, 0)
    assert.equal((await go('/mp/v1/payments', 'POST', '{"v":1}', 'k', { 'x-idempotency-key': 'i1' })).status, 201)
    assert.equal(calls[0][0], 'https://api.mercadopago.com/v1/payments'); assert.equal(calls[0][1].headers.authorization, 'Bearer APP_USR-x'); assert.equal(calls[0][1].headers['x-idempotency-key'], 'i1')
    await go('/db/rest/v1/rpc/ne_unpaid', 'POST', '{}'); assert.equal(calls[1][1].headers.apikey, 'srv')
    const sig = (s) => createHmac('sha256', s).update('id:1;ts:2;').digest('hex')
    const ver = async (v1) => (await (await go('/mp-assinatura', 'POST', JSON.stringify({ manifest: 'id:1;ts:2;', v1 }))).json()).ok
    assert.equal(await ver(sig('whsec')), true); assert.equal(await ver(sig('outro')), false)
  } finally { globalThis.fetch = real; delete globalThis.Deno }
})
