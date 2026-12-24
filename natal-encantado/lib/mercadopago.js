import { createHmac, timingSafeEqual } from 'node:crypto'
import { cfg } from './config.js'

async function mp(path, init = {}) {
  const c = cfg()
  const r = await fetch(c.mpBase + path, {
    ...init, headers: { authorization: `Bearer ${c.mpToken}`, 'content-type': 'application/json', 'x-cofre-key': c.cofreKey, ...init.headers },
    signal: AbortSignal.timeout(15000),
  })
  const body = await r.json().catch(() => ({}))
  if (!r.ok) throw Object.assign(new Error(`Mercado Pago ${r.status}: ${body.message || 'erro'}`), { status: r.status })
  return body
}

export async function createPix(order) {
  const c = cfg()
  const p = await mp('/v1/payments', {
    method: 'POST',
    // A mesma chave para o mesmo pedido: repetir a chamada não cria outra cobrança.
    headers: { 'x-idempotency-key': `ne-${order.id}` },
    body: JSON.stringify({
      transaction_amount: order.amount_cents / 100,
      description: `Natal Encantado - pedido ${order.code}`, // sem nome da criança
      payment_method_id: 'pix',
      external_reference: order.id,
      notification_url: `${c.siteUrl}/api/webhooks/mercadopago`,
      payer: { email: order.email },
    }),
  })
  const t = p.point_of_interaction?.transaction_data
  if (!t?.qr_code) throw new Error('Mercado Pago não devolveu o QR Code Pix')
  return { id: String(p.id), qr: t.qr_code, image: t.qr_code_base64 || '', expires: p.date_of_expiration || null }
}

export const getPayment = (id) => mp(`/v1/payments/${encodeURIComponent(id)}`)

export async function verifySignature({ signature, requestId, dataId, secret, now = Date.now() }) {
  if (!secret || !signature || !dataId) return false
  const parts = Object.fromEntries(String(signature).split(',').map((p) => p.trim().split('=')))
  if (!parts.ts || !/^[0-9a-f]{64}$/.test(parts.v1 || '')) return false
  const ts = Number(parts.ts), ms = ts < 1e12 ? ts * 1000 : ts
  if (!(Math.abs(now - ms) < 24 * 3600e3)) return false
  const manifest = `id:${String(dataId).toLowerCase()};${requestId ? `request-id:${requestId};` : ''}ts:${parts.ts};`
  const c = cfg()
  if (c.cofre) { // o segredo está no cofre; é lá que a assinatura é conferida
    const r = await fetch(c.cofre + '/mp-assinatura', { method: 'POST', headers: { 'content-type': 'application/json', 'x-cofre-key': c.cofreKey },
      body: JSON.stringify({ manifest, v1: parts.v1 }), signal: AbortSignal.timeout(8000) })
    if (!r.ok) throw new Error(`Cofre ${r.status}`)
    return (await r.json()).ok === true
  }
  return timingSafeEqual(Buffer.from(parts.v1, 'hex'), createHmac('sha256', secret).update(manifest).digest())
}
