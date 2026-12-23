import { cfg } from './config.js'

// Contrato v3 da HeyGen (POST /v3/videos, GET /v3/videos/{id}). `ambiguous` = não dá para
// saber se o vídeo foi criado (e cobrado); nesse caso nunca reenviamos sozinhos.
async function hg(path, init = {}) {
  const c = cfg()
  let r
  try {
    r = await fetch(c.heygenBase + path, {
      ...init, headers: { 'x-api-key': c.heygenKey, 'content-type': 'application/json', ...init.headers },
      signal: AbortSignal.timeout(25000),
    })
  } catch (e) { throw Object.assign(new Error(`HeyGen sem resposta: ${e.name}`), { ambiguous: true }) }
  const body = await r.json().catch(() => ({}))
  if (!r.ok) throw Object.assign(new Error(`HeyGen ${r.status}: ${body.error?.message || body.message || 'erro'}`),
    { ambiguous: r.status >= 500 || r.status === 409, retry: r.status === 429 })
  return body.data ?? body
}

export async function createVideo(order) {
  const c = cfg()
  const send = () => hg('/v3/videos', {
    method: 'POST',
    // Dentro de 24 h a HeyGen devolve a resposta original para a mesma chave, sem novo vídeo.
    headers: { 'idempotency-key': `ne-${order.id}-${order.attempts}` },
    body: JSON.stringify({
      type: 'avatar', avatar_id: c.heygenAvatar, voice_id: c.heygenVoice, script: order.script,
      title: `NE ${order.code}`, // sem nome da criança
      resolution: '1080p', aspect_ratio: c.heygenRatio, output_format: 'mp4',
      engine: { type: c.heygenEngine }, // explícito: o padrão da HeyGen muda em 01/01/2027
      voice_settings: { speed: c.heygenSpeed },
      callback_url: `${c.siteUrl}/api/webhooks/heygen`, callback_id: order.id,
    }),
  })
  const d = await send().catch((e) => { if (e.ambiguous) return send(); throw e })
  const id = d.video_id || d.id
  if (!id) throw Object.assign(new Error('HeyGen não devolveu video_id'), { ambiguous: true })
  return String(id)
}

export async function getVideo(id) {
  const d = await hg(`/v3/videos/${encodeURIComponent(id)}`)
  return { status: d.status, url: d.video_url, duration: d.duration, error: d.failure_message || d.failure_code }
}
