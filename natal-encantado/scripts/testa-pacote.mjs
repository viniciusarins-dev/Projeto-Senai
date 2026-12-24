// Roda a função de segundo plano JÁ EMPACOTADA, com serviços simulados. Uso: node testa-pacote.mjs <pasta do zip aberto> <clipe.mp4> <saida.mp4>
import { createServer } from 'node:http'
import { readFileSync, writeFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import { join } from 'node:path'
const [, , dir, clip, saida] = process.argv, calls = []
let out = null, base
const srv = createServer(async (q, r) => {
  const parts = []; for await (const d of q) parts.push(d)
  const send = (o) => { r.setHeader('content-type', 'application/json'); r.end(JSON.stringify(o)) }, fn = q.url.split('/rpc/')[1]
  if (fn) { calls.push(fn); return send(fn === 'ne_rendering' ? [{ id: 'x', code: 'T', child_name: 'Gabriel', provider_video_id: 'v' }] : fn === 'ne_claim_job' ? null : true) }
  if (q.url.startsWith('/v3/videos')) return send({ data: { status: 'completed', duration: 13.0317, video_url: base + '/clip' } })
  if (q.url === '/clip') return r.end(readFileSync(clip))
  if (q.url.includes('/upload/sign') && q.method === 'POST') return send({ url: '/object/upload/sign/x?token=1' })
  if (q.method === 'PUT') { out = Buffer.concat(parts); return send({}) }
  send(null)
})
await new Promise((ok) => srv.listen(0, '127.0.0.1', ok)); base = `http://127.0.0.1:${srv.address().port}`
Object.assign(process.env, { SUPABASE_URL: base, SUPABASE_SERVICE_ROLE_KEY: 'k', HEYGEN_API_BASE: base, HEYGEN_API_KEY: 'k', HEYGEN_AVATAR_ID: 'a', HEYGEN_VOICE_ID: 'v', DAILY_BUDGET_USD: '5', CRON_SECRET: 'c', SITE_URL: base })
const { default: fn } = await import(pathToFileURL(join(dir, 'netlify/functions/tarefa-background.mjs'))), t = Date.now()
await fn(new Request(base, { method: 'POST', headers: { authorization: 'Bearer c' }, body: '{"task":"tick"}' }))
console.log({ segundos: (Date.now() - t) / 1000, MB: out && out.length / 1e6, calls }); srv.close()
if (out) writeFileSync(saida, out); else process.exit(1)
