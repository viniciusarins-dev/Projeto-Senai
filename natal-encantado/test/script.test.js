import test from 'node:test'
import assert from 'node:assert/strict'
import { validate, buildScript, dedupeKey } from '../lib/script.js'
import { verifySignature } from '../lib/mercadopago.js'
import { pedido, sign } from './helpers.js'

test('roteiro usa a pronúncia na fala e concorda com a frase do formulário', () => {
  const { data } = validate(pedido({ childName: 'Kauê', pronunciation: 'Cauê', achievement: 'Você aprendeu a andar de bicicleta.' }))
  const s = buildScript(data)
  assert.match(s, /Olá, Cauê!/); assert.match(s, /Que orgulho, Cauê!/); assert.doesNotMatch(s, /Kauê|undefined|null|\.\./)
  assert.match(s, /Soube que você aprendeu a andar de bicicleta\. Que orgulho/)
})
test('roteiro máximo continua curto o bastante para um vídeo', () => {
  const s = buildScript({ childName: 'A'.repeat(20), pronunciation: 'B'.repeat(20), achievement: 'c'.repeat(55), detail: 'e'.repeat(45), message: 'd'.repeat(45), tier: 'premium' })
  assert.ok(s.length < 300, String(s.length))
})
test('recusa contato, nome com número, falta de consentimento e campos longos', () => {
  const bad = { tier: 'premium', detail: 'cuida do irmão', childName: 'Ana2', achievement: 'x', message: 'liga 11999998888', email: 'a@b', adult: false }
  assert.deepEqual(Object.keys(validate(bad).errors).sort(), ['achievement', 'adult', 'childName', 'email', 'message'])
  assert.equal(validate(null).ok, false)
})
test('conteúdo sensível vai para revisão, conteúdo comum não', () => {
  assert.equal(validate(pedido({ tier: 'premium', detail: 'cuida do irmão', message: 'você é muito burro' })).data.flagged, true)
  assert.equal(validate(pedido({ message: 'a vovó Lúcia te ama' })).data.flagged, false)
})
test('deduplicação ignora maiúsculas e distingue conteúdo', () => {
  const k = (o) => dedupeKey(validate(pedido(o)).data)
  assert.equal(k({ childName: 'miguel' }), k({})); assert.notEqual(k({ childName: 'Ana' }), k({}))
})
test('assinatura do Mercado Pago', async () => {
  const h = sign('9000'), a = { signature: h['x-signature'], requestId: 'r1', dataId: '9000', secret: 'whsec' }
  assert.equal(await verifySignature(a), true)
  assert.equal(await verifySignature({ ...a, dataId: '9001' }), false)
  assert.equal(await verifySignature({ ...a, secret: 'outra' }), false)
  assert.equal(await verifySignature({ ...a, secret: '' }), false)
  assert.equal(await verifySignature({ ...a, signature: 'ts=1,v1=zz' }), false)
  assert.equal(await verifySignature({ ...a, now: Date.now() + 2 * 864e5 }), false)
})
