import { createHash, timingSafeEqual } from 'node:crypto'
const h = (s) => createHash('sha256').update(String(s)).digest()
export const sameSecret = (given, expected) => Boolean(expected) && timingSafeEqual(h(given || ''), h(expected))
export const bearer = (req) => String(req.headers.authorization || '').replace(/^Bearer /, '')
export const isOwner = (req, c) => c.adminToken.length >= 24 && sameSecret(bearer(req), c.adminToken)
export const handler = (methods, fn) => async (req, res) => {
  res.setHeader('cache-control', 'no-store')
  if (!methods.includes(req.method)) return res.status(405).json({ error: 'Método não permitido' })
  try { await fn(req, res) } catch (e) {
    console.error(req.url?.split('?')[0], e.message)
    if (!res.headersSent) res.status(500).json({ error: 'Não foi possível concluir agora. Tente de novo em instantes.' })
  }
}
