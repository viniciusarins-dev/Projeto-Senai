import { PGlite } from '@electric-sql/pglite'
import { mkdtempSync, readFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import ffmpeg from 'ffmpeg-static'
import { createServer } from 'node:http'
import { createHmac } from 'node:crypto'
import { useStore } from '../lib/store.js'

// Clipe sintético de 4 s, só para exercitar a montagem de verdade.
const tmp = mkdtempSync(join(tmpdir(), 'ne-t-'))
execFileSync(ffmpeg, ['-v', 'error', '-f', 'lavfi', '-i', 'testsrc=s=270x480:r=25:d=4', '-f', 'lavfi', '-i', 'sine=300:d=4', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', join(tmp, 's.mp4')])
export const SAMPLE = readFileSync(join(tmp, 's.mp4'))

export async function pgStore() {
  const db = new PGlite()
  await db.exec('create role anon; create role authenticated; create role service_role bypassrls; grant usage on schema public to anon, authenticated, service_role;')
  await db.exec(readFileSync(new URL('../supabase/migrations/0001_natal_encantado.sql', import.meta.url), 'utf8'))
  await db.exec(readFileSync(new URL('../supabase/migrations/0002_conferencia_por_minuto.sql', import.meta.url), 'utf8'))
  await db.exec(readFileSync(new URL('../supabase/migrations/0004_capacidade.sql', import.meta.url), 'utf8'))
  await db.exec('create schema vault; create table vault.decrypted_secrets(name text, decrypted_secret text)') // no Supabase o Vault já existe
  const files = new Map()
  const s = {
    db, files,
    rpc: async (fn, args = {}) => {
      const k = Object.keys(args)
      const { rows } = await db.query(`select ${fn}(${k.map((n, i) => `${n} => $${i + 1}`).join(',')}) as r`, k.map((n) => args[n]))
      return rows[0].r === '' ? null : rows[0].r
    },
    upload: async (p, b) => { files.set(p, b) },
    remove: async (p) => { files.delete(p) },
    signedUrl: async (p) => `/__video/${p}`,
  }
  useStore(s)
  return s
}

const body = (req) => new Promise((ok) => { let b = ''; req.on('data', (d) => (b += d)); req.on('end', () => ok(b ? JSON.parse(b) : {})) })

/** Simula Mercado Pago e HeyGen. NÃO substitui o teste no sandbox real. */
export async function mocks({ mp4 = SAMPLE } = {}) {
  const st = { payments: new Map(), byKey: new Map(), videos: new Map(), heygenMode: 'ok', balance: 100, voice: 4, tts: 0, ttsFail: false, submits: 0, keys: [], bodies: [] }
  const srv = createServer(async (req, res) => {
    const send = (c, o) => { res.writeHead(c, { 'content-type': 'application/json' }); res.end(JSON.stringify(o)) }
    const b = req.method === 'POST' ? await body(req) : null
    if (b) st.bodies.push([req.url, b])
    if (req.url === '/v1/payments') {
      const key = req.headers['x-idempotency-key']
      if (!st.byKey.has(key)) {
        const id = String(9000 + st.payments.size)
        st.payments.set(id, { id, status: 'pending', currency_id: 'BRL', live_mode: false, ...b, point_of_interaction: { transaction_data: { qr_code: 'SIMULACAO-PIX-' + id, qr_code_base64: '' } } })
        st.byKey.set(key, id)
      }
      return send(201, st.payments.get(st.byKey.get(key)))
    }
    let m
    if ((m = req.url.match(/^\/v1\/payments\/(\w+)/))) return st.payments.has(m[1]) ? send(200, st.payments.get(m[1])) : send(404, {})
    if (req.url === '/v3/users/me') return st.balance == null ? send(500, {}) : send(200, { data: { wallet: { remaining_balance: st.balance } } })
    if (req.url === '/v3/models/audio/tts') { st.tts++; return st.ttsFail ? send(429, { error: { message: 'limite' } }) : send(200, { data: { audio_url: 'https://voz.test/a.wav', duration: st.voice } }) }
    if (req.url === '/v3/videos') {
      st.submits++; st.keys.push(req.headers['idempotency-key'])
      if (st.heygenMode === '429') return send(429, { error: { message: 'limite' } })
      if (st.heygenMode === '500') return send(500, {})
      if (st.heygenMode === '400') return send(400, { error: { message: 'roteiro inválido' } })
      const id = 'video-' + st.submits.toString().padStart(4, '0')
      st.videos.set(id, { status: 'processing' })
      return send(200, { data: { video_id: id } })
    }
    if ((m = req.url.match(/^\/v3\/videos\/(.+)/))) return send(200, { data: st.videos.get(m[1]) || { status: 'failed', failure_message: 'inexistente' } })
    if (req.url === '/file.mp4') { res.writeHead(200); return res.end(mp4) }
    send(404, {})
  })
  await new Promise((ok) => srv.listen(0, '127.0.0.1', ok))
  const base = `http://127.0.0.1:${srv.address().port}`
  Object.assign(process.env, { MP_API_BASE: base, HEYGEN_API_BASE: base })
  return { st, base, close: () => srv.close(),
    finishVideos: () => { for (const v of st.videos.values()) if (v.status === 'processing') Object.assign(v, { status: 'completed', duration: 4, video_url: base + '/file.mp4' }) } }
}

export const testEnv = () => Object.assign(process.env, {
  SALES_OPEN: 'true', PREMIUM_OPEN: 'true', PRICE_ENCANTADO_CENTS: '1990', PRICE_PREMIUM_CENTS: '2990', MAX_OPEN_ORDERS: '50', MAX_ORDERS_PER_DAY: '50', SITE_URL: 'https://exemplo.test', MP_ACCESS_TOKEN: 'TEST-mp-secreto', MP_WEBHOOK_SECRET: 'whsec',
  HEYGEN_API_KEY: 'hg-secreto', HEYGEN_AVATAR_ID: 'av', HEYGEN_VOICE_ID: 'vz', DAILY_BUDGET_USD: '20', REVIEW_ALL: 'false',
  ADMIN_TOKEN: 'admin-token-de-teste-1234567890', CRON_SECRET: 'cron-segredo', RESEND_API_KEY: '', GMAIL_USER: '', GMAIL_APP_PASSWORD: '', META_PIXEL_ID: '', MP_REQUIRE_LIVE: 'false' })

export async function invoke(fn, { method = 'GET', headers = {}, query = {}, body } = {}) {
  let status = 200, out
  const res = { headersSent: false, setHeader() {}, status(s) { status = s; return res }, json(o) { out = o; res.headersSent = true; return res } }
  await fn({ method, headers, query, body, url: '/teste' }, res)
  return { status, body: out }
}

export const sign = (id, secret = 'whsec', ts = Date.now()) => ({ 'x-request-id': 'r1',
  'x-signature': `ts=${ts},v1=${createHmac('sha256', secret).update(`id:${id};request-id:r1;ts:${ts};`).digest('hex')}` })
export const pedido = (o = {}) => ({ tier: 'encantado', childName: 'Miguel', pronunciation: '', achievement: 'aprendeu a ler', message: '', email: 'resp@exemplo.test', adult: true, ...o })
