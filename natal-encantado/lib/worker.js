import { cfg, videoReady } from './config.js'
import { store } from './store.js'
import { createSpeech, createVideo, getVideo } from './heygen.js'
import { getPayment } from './mercadopago.js'
import { mailReady, sendMail } from './email.js'
import { montar } from './montagem.js'
import { PLANOS } from '../public/roteiro.js'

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
  const job = await store.rpc('ne_claim_job', { p_budget: c.dailyBudget })
  if (!job) return { idle: true }
  if (job.budget_exceeded) return job
  let videoId
  let voice
  try {
    voice = await createSpeech(job)
    if (voice.duration > PLANOS[job.tier].maxSeconds + 3) throw new Error(`Fala longa demais: ${voice.duration.toFixed(1)} s. Encurte o roteiro.`)
  } catch (e) { // ainda não houve vídeo, logo não houve custo relevante
    const status = await store.rpc('ne_fail_job', { p_id: job.id, p_error: e.message, p_retry: Boolean(e.retry || e.ambiguous), p_charged: false })
    return { failed: job.id, status }
  }
  await store.rpc('ne_set_cost', { p_id: job.id, p_usd: Math.ceil(voice.duration) / 60 * c.usdPerMinute })
  try { videoId = await createVideo(job, voice.url) } catch (e) {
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
  if (!(await store.rpc('ne_lock_render', { p_id: order.id }))) return 'montando'
  try { return await finish(order, v) } catch (e) {
    await store.rpc('ne_render_error', { p_id: order.id, p_error: `Montagem: ${e.message}` }); throw e
  }
}

async function finish(order, v) {
  const r = await fetch(v.url, { signal: AbortSignal.timeout(50000) })
  if (!r.ok) throw new Error(`Download do vídeo falhou: ${r.status}`)
  const bytes = Buffer.from(await r.arrayBuffer())
  if (bytes.length < 1000 || bytes.toString('latin1', 4, 8) !== 'ftyp') throw new Error('Arquivo recebido não é MP4')
  const final = await montar(bytes, { childName: order.child_name, duration: Number(v.duration) })
  const path = `${order.id}.mp4`
  await store.upload(path, final.bytes)
  await store.rpc('ne_complete', { p_id: order.id, p_path: path, p_duration: final.duration })
  await avisarDono(order)
  return 'checking' // só vai ao cliente depois da conferência no painel
}

// O prazo publicado depende de alguém conferir logo. Uma falha aqui não atrapalha o pedido.
async function avisarDono({ code }) {
  const c = cfg()
  if (!c.gmailUser || !mailReady(c)) return
  await sendMail({ to: c.gmailUser, subject: `Conferir vídeo ${code}`, text: `O vídeo do pedido ${code} está pronto para conferência:\n${c.siteUrl}/admin.html` })
    .catch((e) => console.error('Aviso ao dono', code, e.message))
}

export async function notify(order) {
  const c = cfg()
  if (!mailReady(c) || !(await store.rpc('ne_claim_email', { p_id: order.id }))) return
  try {
    await sendMail({ to: order.email, subject: 'Seu vídeo do Papai Noel está pronto',
      text: `Olá!\n\nO vídeo do pedido ${order.code} está pronto. Assista e baixe aqui:\n${c.siteUrl}/pedido.html#${order.token}\n\nO link é pessoal e fica disponível por 30 dias.\n\nNatal Encantado` })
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

/** Rede de segurança: Pix sem aviso e, depois, um ciclo normal. */
export async function conferir() {
  for (const id of await store.rpc('ne_unpaid')) await syncPayment(id).catch((e) => console.error('Pix', id, e.message))
  return tick()
}

export async function purge() {
  const list = await store.rpc('ne_purge_candidates')
  for (const { id, video_path } of list) {
    if (video_path) await store.remove(video_path)
    await store.rpc('ne_purge', { p_id: id })
  }
  return list.length
}
