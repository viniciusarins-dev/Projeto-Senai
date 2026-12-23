import test from 'node:test'
import assert from 'node:assert/strict'
import { validate, buildScript, dedupeKey } from '../lib/script.js'
import { verifySignature } from '../lib/mercadopago.js'
import { pedido, sign } from './helpers.js'

test('roteiro usa a pronúncia na fala e concorda com a frase do formulário', () => {
  const { data } = validate(pedido({ childName: 'Kauê', pronunciation: 'Cauê', achievement: 'Você aprendeu a andar de bicicleta.' }))
  const s = buildScript(data)
  assert.match(s, /Olá, Cauê!/); assert.match(s, /Feliz Natal, Cauê!/); assert.doesNotMatch(s, /Kauê|undefined|null|\.\./)
  assert.match(s, /Soube que você aprendeu a andar de bicicleta\. Isso/)
})
test('roteiro máximo continua curto o bastante para um vídeo', () => {
  const s = buildScript({ childName: 'A'.repeat(30), pronunciation: 'B'.repeat(40), achievement: 'c'.repeat(120), message: 'd'.repeat(160) })
  assert.ok(s.length < 900, String(s.length))
})
test('recusa contato, nome com número, falta de consentimento e campos longos', () => {
  const bad = { childName: 'Ana2', achievement: 'x', message: 'liga 11999998888', email: 'a@b', adult: false }
  assert.deepEqual(Object.keys(validate(bad).errors).sort(), ['achievement', 'adult', 'childName', 'email', 'message'])
  assert.equal(validate(null).ok, false)
})
test('conteúdo sensível vai para revisão, conteúdo comum não', () => {
  assert.equal(validate(pedido({ message: 'você é muito burro' })).data.flagged, true)
  assert.equal(validate(pedido({ message: 'a vovó Lúcia te ama' })).data.flagged, false)
})
test('deduplicação ignora maiúsculas e distingue conteúdo', () => {
  const k = (o) => dedupeKey(validate(pedido(o)).data)
  assert.equal(k({ childName: 'miguel' }), k({})); assert.notEqual(k({ childName: 'Ana' }), k({}))
})
test('assinatura do Mercado Pago', () => {
  const h = sign('9000'), a = { signature: h['x-signature'], requestId: 'r1', dataId: '9000', secret: 'whsec' }
  assert.equal(verifySignature(a), true)
  assert.equal(verifySignature({ ...a, dataId: '9001' }), false)
  assert.equal(verifySignature({ ...a, secret: 'outra' }), false)
  assert.equal(verifySignature({ ...a, secret: '' }), false)
  assert.equal(verifySignature({ ...a, signature: 'ts=1,v1=zz' }), false)
  assert.equal(verifySignature({ ...a, now: Date.now() + 2 * 864e5 }), false)
})
