import { createHmac, timingSafeEqual } from 'node:crypto'
import { cfg } from './config.js'

async function mp(path, init = {}) {
  const c = cfg()
  const r = await fetch(c.mpBase + path, {
    ...init, headers: { authorization: `Bearer ${c.mpToken}`, 'content-type': 'application/json', ...init.headers },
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
      // O Pix vence antes da reserva da vaga (40 min): ninguém paga sem haver capacidade. O mínimo do Mercado Pago é 30.
      date_of_expiration: new Date(Date.now() + 32 * 60e3).toISOString().replace('Z', '+00:00'),
      external_reference: order.id,
      // Só o formato novo: o antigo (IPN) não tem assinatura verificável e seria recusado com 401.
      notification_url: `${c.siteUrl}/api/webhooks/mercadopago?source_news=webhooks`,
      payer: { email: order.email },
    }),
  })
  const t = p.point_of_interaction?.transaction_data
  if (!t?.qr_code) throw new Error('Mercado Pago não devolveu o QR Code Pix')
  return { id: String(p.id), qr: t.qr_code, image: t.qr_code_base64 || '', expires: p.date_of_expiration || null }
}

export const getPayment = (id) => mp(`/v1/payments/${encodeURIComponent(id)}`)

export function verifySignature({ signature, requestId, dataId, secret, now = Date.now() }) {
  if (!secret || !signature || !dataId) return false
  const parts = Object.fromEntries(String(signature).split(',').map((p) => p.trim().split('=')))
  if (!parts.ts || !/^[0-9a-f]{64}$/.test(parts.v1 || '')) return false
  const ts = Number(parts.ts), ms = ts < 1e12 ? ts * 1000 : ts
  if (!(Math.abs(now - ms) < 24 * 3600e3)) return false
  const manifest = `id:${String(dataId).toLowerCase()};${requestId ? `request-id:${requestId};` : ''}ts:${parts.ts};`
  return timingSafeEqual(Buffer.from(parts.v1, 'hex'), createHmac('sha256', secret).update(manifest).digest())
}
