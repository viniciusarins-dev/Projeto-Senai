// Servidor local com Mercado Pago e HeyGen SIMULADOS. Nada aqui cobra ou gera vídeo real.
import { createServer } from 'node:http'
import { readFile, stat } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { join, normalize, extname } from 'node:path'
import { pgStore, mocks, testEnv } from '../test/helpers.js'
import { syncPayment, tick } from '../lib/worker.js'

const PORT = Number(process.env.PORT || 3000), pub = new URL('../public', import.meta.url).pathname
testEnv()
const sample = process.env.SAMPLE_MP4
const m = await mocks(sample ? { mp4: await readFile(sample) } : {}), s = await pgStore()
Object.assign(process.env, { SITE_URL: `http://localhost:${PORT}`, REVIEW_ALL: process.env.DEV_REVIEW || 'false', DELIVERY_TEXT: 'Simulação local' })
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.mp4': 'video/mp4', '.jpg': 'image/jpeg', '.png': 'image/png', '.svg': 'image/svg+xml', '.woff2': 'font/woff2' }
const csp = JSON.parse(await readFile(new URL('../vercel.json', import.meta.url))).headers[0].headers.find((h) => h.key === 'Content-Security-Policy').value

createServer(async (req, res) => {
  const u = new URL(req.url, 'http://x')
  res.status = (c) => { res.statusCode = c; return res }
  res.json = (o) => { res.setHeader('content-type', 'application/json'); res.end(JSON.stringify(o)); return res }
  try {
    if (u.pathname === '/__pagar') { // simula o Pix pago do pedido mais recente
      const p = [...m.st.payments.values()].at(-1); p.status = 'approved'
      await syncPayment(p.id); await tick(); return res.json({ ok: true })
    }
    if (u.pathname === '/__video-pronto') { m.finishVideos(); return res.json(await tick()) }
    if (u.pathname.startsWith('/__video/')) { res.setHeader('content-type', 'video/mp4'); return res.end(s.files.get(u.pathname.slice(9))) }
    if (u.pathname.startsWith('/api/')) {
      const f = new URL(`..${normalize(u.pathname)}.js`, import.meta.url)
      if (!existsSync(f)) return res.status(404).json({})
      let b = ''; for await (const d of req) b += d
      req.query = Object.fromEntries(u.searchParams); req.body = b ? JSON.parse(b) : undefined
      return await (await import(f)).default(req, res)
    }
    const p = join(pub, normalize(u.pathname === '/' ? '/index.html' : u.pathname))
    if (!p.startsWith(pub) || !(await stat(p).catch(() => null))?.isFile()) return res.status(404).end('404')
    res.setHeader('content-type', TYPES[extname(p)] || 'application/octet-stream'); res.setHeader('content-security-policy', csp)
    res.end(await readFile(p))
  } catch (e) { console.error(e); if (!res.headersSent) res.status(500).json({ error: e.message }) }
}).listen(PORT, () => console.log(`Simulação local: http://localhost:${PORT}`))
