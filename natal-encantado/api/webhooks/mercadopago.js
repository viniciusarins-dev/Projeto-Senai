import { waitUntil } from '@vercel/functions'
import { cfg } from '../../lib/config.js'
import { handler } from '../../lib/http.js'
import { verifySignature } from '../../lib/mercadopago.js'
import { syncPayment, tick } from '../../lib/worker.js'

export default handler(['POST'], async (req, res) => {
  const dataId = req.query['data.id'] || req.body?.data?.id
  const ok = verifySignature({ signature: req.headers['x-signature'], requestId: req.headers['x-request-id'], dataId, secret: cfg().mpSecret })
  if (!ok) return res.status(401).json({ error: 'Assinatura inválida' })
  if ((req.query.type || req.body?.type) !== 'payment') return res.json({ ignored: true })
  // Erro aqui vira 500 e o Mercado Pago reenvia; a confirmação é idempotente.
  // 404 é o teste do painel ou pagamento de outra origem; os nossos são conferidos a cada minuto pelo agendador.
  const r = await syncPayment(dataId).catch((e) => { if (e.status === 404) return { ignored: true }; throw e })
  if (r?.ignored) return res.json({ ignored: true })
  // Responde já e grava em seguida: o Mercado Pago não espera a HeyGen.
  const work = r?.changed ? tick().catch((e) => console.error('tick', e.message)) : null
  if (work) waitUntil(work)
  res.json({ ok: true })
  await work
})
