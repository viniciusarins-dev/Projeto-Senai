import { randomBytes, createHash } from 'node:crypto'
import { cfg, pixReady } from '../lib/config.js'
import { handler, isOwner } from '../lib/http.js'
import { store } from '../lib/store.js'
import { validate, buildScript, dedupeKey } from '../lib/script.js'
import { createPix } from '../lib/mercadopago.js'
import { syncPayment, tick } from '../lib/worker.js'
import { depois } from '../lib/depois.js'
import { limits, quote } from '../lib/capacidade.js'
import { PLANOS } from '../public/roteiro.js'

const LABEL = { awaiting_payment: 'Aguardando pagamento', review: 'Pagamento confirmado. Roteiro em conferência',
  queued: 'Na fila de gravação', submitting: 'Gravando', rendering: 'Gravando', checking: 'Conferindo o vídeo antes de enviar', ready: 'Pronto',
  needs_attention: 'Nossa equipe está finalizando seu vídeo', cancelled: 'Pedido expirado', refunded: 'Reembolsado' }

// Um Pix vencido não pode mais ser pago; a página pede um pedido novo.
const expired = (o) => o.status === 'awaiting_payment' && o.payment_expires_at && new Date(o.payment_expires_at) < new Date()
const view = async (o) => ({
  code: o.code, plan: PLANOS[o.tier].nome, status: o.status, label: expired(o) ? 'O Pix venceu. Faça um novo pedido' : LABEL[o.status], expired: Boolean(expired(o)), paid: Boolean(o.paid_at), amountCents: o.amount_cents,
  pix: o.status === 'awaiting_payment' && o.payment_qr && !expired(o) ? { code: o.payment_qr, image: o.payment_qr_image, expires: o.payment_expires_at } : null,
  video: o.status === 'ready' && o.video_path ? { play: await store.signedUrl(o.video_path, 3600), download: await store.signedUrl(o.video_path, 3600, true) } : null,
})

export default handler(['GET', 'POST'], async (req, res) => {
  const c = cfg(), owner = isOwner(req, c)
  if (req.method === 'GET') {
    // O token vem em cabeçalho para não ficar em logs de URL.
    const token = String(req.headers['x-order-token'] || '')
    let o = /^[\w-]{20,64}$/.test(token) ? await store.rpc('ne_get_order', { p_token: token }) : null
    if (!o) return res.status(404).json({ error: 'Pedido não encontrado' })
    // Cobre webhook perdido: confere o pagamento na fonte (o painel e o cron cuidam do vídeo).
    if (!o.paid_at && o.payment_id && c.mpToken) {
      try { const r = await syncPayment(o.payment_id); 
        if (r?.changed) { o = await store.rpc('ne_get_order', { p_token: token }); const w = depois('tick', tick); if (process.env.NE_HOST === 'netlify') await w } }
      catch (e) { console.error('Conferência de pagamento', o.code, e.message) }
    }
    return res.json(await view(o))
  }

  if (!(c.salesOpen || owner) || !(pixReady(c, owner) || c.whatsapp)) return res.status(503).json({ error: 'As vendas ainda não estão abertas.' })
  const v = validate(req.body)
  if (!v.ok) return res.status(422).json({ error: 'Confira os campos destacados.', fields: v.errors })
  const d = v.data
  const ip = String(req.headers['x-forwarded-for'] || '').split(',')[0]
  if (d.tier === 'premium' && !c.premiumOpen && !owner) return res.status(409).json({ error: 'O Encantado Premium ainda não está disponível.' })
  const cap = await limits(c).catch((e) => { console.error('Saldo', e.message); return null })
  if (!cap) return res.status(503).json({ error: 'Não conseguimos confirmar as vagas agora. Tente novamente em alguns minutos.' })
  let o = await store.rpc('ne_create_order', { p: {
    tier: d.tier, detail: d.detail || null, max_open: cap.maxOpen, max_day: cap.maxDay, balance_usd: cap.balance, budget_usd: cap.budget,
    quote_usd: quote(d.tier, c),
    token: randomBytes(24).toString('base64url'), dedupe_key: dedupeKey(d), child_name: d.childName, pronunciation: d.pronunciation || null,
    achievement: d.achievement, message: d.message || null, email: d.email, script: buildScript(d), flagged: d.flagged,
    ip_hash: createHash('sha256').update(c.adminToken + ip).digest('hex'), amount_cents: c.prices[d.tier] } })
  if (o.error === 'sold_out') return res.status(409).json({ error: 'As vagas de agora acabaram. Tente novamente mais tarde.' })
  if (o.error) return res.status(429).json({ error: 'Muitos pedidos em sequência. Tente novamente em uma hora.' })

  let warning = null
  if (o.status === 'awaiting_payment' && !o.payment_id && pixReady(c, owner)) {
    try {
      const p = await createPix(o)
      o = await store.rpc('ne_attach_payment', { p_id: o.id, p_payment_id: p.id, p_qr: p.qr, p_qr_image: p.image, p_expires: p.expires })
    } catch (e) { console.error('Pix', o.code, e.message); warning = 'O Pix automático está indisponível agora.' }
  }
  res.status(201).json({ token: o.token, script: o.script, warning, ...(await view(o)) })
})
