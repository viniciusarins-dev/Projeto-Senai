import { cfg, videoReady } from './config.js'
import { store } from './store.js'
import { createVideo, getVideo } from './heygen.js'
import { getPayment } from './mercadopago.js'
import { addMusic } from './mix.js'

/** Consulta o pagamento na API do Mercado Pago (nunca confia no corpo do webhook). */
export async function syncPayment(paymentId) {
  const c = cfg(), p = await getPayment(paymentId)
  const ref = String(p.external_reference || '')
  if (!/^[0-9a-f-]{36}$/i.test(ref)) return { ignored: 'referência desconhecida' }
  if (['refunded', 'charged_back'].includes(p.status)) { await store.rpc('ne_mark_refunded', { p_id: ref }); return { refunded: true } }
  if (p.status !== 'approved') return { status: p.status }
  if (p.currency_id !== 'BRL') return { ignored: 'moeda' }
  if (c.mpRequireLive && p.live_mode !== true) return { ignored: 'pagamento de teste' }
  return store.rpc('ne_confirm_payment', { p_id: ref, p_payment_id: String(p.id),
    p_amount: Math.round(Number(p.transaction_amount) * 100), p_review_all: c.reviewAll, p_manual: false })
}

export async function submitNext() {
  const c = cfg()
  if (!videoReady(c)) return { skipped: 'HeyGen não configurada' }
  const job = await store.rpc('ne_claim_job', { p_budget: c.dailyBudget, p_usd_per_min: c.usdPerMinute })
  if (!job) return { idle: true }
  if (job.budget_exceeded) return job
  let videoId
  try { videoId = await createVideo(job) } catch (e) {
    const status = await store.rpc('ne_fail_job', { p_id: job.id, p_error: e.message, p_retry: Boolean(e.retry), p_charged: Boolean(e.ambiguous) })
    return { failed: job.id, status }
  }
  await store.rpc('ne_submitted', { p_id: job.id, p_video_id: videoId })
  return { submitted: job.id }
}

export async function syncVideo(order) {
  const v = await getVideo(order.provider_video_id)
  if (v.status === 'failed' || v.status === 'cancelled') {
    return store.rpc('ne_fail_job', { p_id: order.id, p_error: `HeyGen: ${v.error || 'falha'}`, p_retry: true, p_charged: true })
  }
  if (v.status !== 'completed' || !v.url) return v.status
  const r = await fetch(v.url, { signal: AbortSignal.timeout(50000) })
  if (!r.ok) throw new Error(`Download do vídeo falhou: ${r.status}`)
  const bytes = Buffer.from(await r.arrayBuffer())
  if (bytes.length < 1000 || bytes.toString('latin1', 4, 8) !== 'ftyp') throw new Error('Arquivo recebido não é MP4')
  // Sem a trilha o vídeo ainda serve ao cliente; falha aqui não pode travar a entrega.
  const final = await addMusic(bytes, Number(v.duration)).catch((e) => { console.error('Trilha', order.code, e.message); return bytes })
  const path = `${order.id}.mp4`
  await store.upload(path, final)
  if (await store.rpc('ne_complete', { p_id: order.id, p_path: path, p_duration: v.duration || null })) await notify(order)
  return 'ready'
}

async function notify(order) {
  const c = cfg()
  if (!c.resendKey || !c.emailFrom || !(await store.rpc('ne_claim_email', { p_id: order.id }))) return
  try {
    const r = await fetch('https://api.resend.com/emails', {
      method: 'POST', headers: { authorization: `Bearer ${c.resendKey}`, 'content-type': 'application/json' },
      body: JSON.stringify({ from: c.emailFrom, to: [order.email], subject: 'Seu vídeo do Papai Noel está pronto',
        text: `Olá!\n\nO vídeo do pedido ${order.code} está pronto. Assista e baixe aqui:\n${c.siteUrl}/pedido.html#${order.token}\n\nO link é pessoal e fica disponível por 30 dias.\n\nNatal Encantado` }),
      signal: AbortSignal.timeout(10000) })
    if (!r.ok) throw new Error(String(r.status))
  } catch (e) {
    console.error('Falha no e-mail do pedido', order.code, e.message)
    await store.rpc('ne_release_email', { p_id: order.id })
  }
}

/** Um ciclo completo; seguro para rodar em paralelo (webhooks, cron e painel). */
export async function tick() {
  const out = { videos: [], jobs: [] }
  for (const o of await store.rpc('ne_rendering')) {
    try { out.videos.push([o.code, await syncVideo(o)]) } catch (e) { out.videos.push([o.code, `erro: ${e.message}`]) }
  }
  for (let i = 0; i < 5; i++) {
    const r = await submitNext()
    out.jobs.push(r)
    if (!r.submitted && !r.failed) break
  }
  return out
}

export async function purge() {
  const list = await store.rpc('ne_purge_candidates')
  for (const { id, video_path } of list) {
    if (video_path) await store.remove(video_path)
    await store.rpc('ne_purge', { p_id: id })
  }
  return list.length
}
