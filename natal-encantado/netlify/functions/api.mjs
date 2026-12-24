import { adaptar } from '../lib/adaptador.mjs'
import admin from '../../api/admin.js'
import config_ from '../../api/config.js'
import cron from '../../api/cron.js'
import orders from '../../api/orders.js'
import heygen from '../../api/webhooks/heygen.js'
import mercadopago from '../../api/webhooks/mercadopago.js'

const rotas = { admin, config: config_, cron, orders, 'webhooks/heygen': heygen, 'webhooks/mercadopago': mercadopago }
export default async (request, context) => {
  const u = new URL(request.url), fn = Object.hasOwn(rotas, u.pathname.slice(5)) && rotas[u.pathname.slice(5)]
  if (!fn) return Response.json({ error: 'Não encontrado' }, { status: 404 })
  process.env.NE_ORIGIN = u.origin
  return adaptar(fn, request, context)
}
export const config = { path: '/api/*' }
