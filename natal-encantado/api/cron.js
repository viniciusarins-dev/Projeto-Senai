import { waitUntil } from '@vercel/functions'
import { cfg } from '../lib/config.js'
import { handler, bearer, sameSecret } from '../lib/http.js'
import { store } from '../lib/store.js'
import { syncPayment, tick, purge } from '../lib/worker.js'
export default handler(['GET', 'POST'], async (req, res) => {
  // Duas origens: o cron diário da Vercel e o agendador por minuto do Supabase.
  const daily = sameSecret(bearer(req), cfg().cronSecret)
  if (!daily && !(bearer(req) && await store.rpc('ne_cron_ok', { p_secret: bearer(req) }))) return res.status(401).json({ error: 'Não autorizado' })
  const work = (async () => {
    for (const id of await store.rpc('ne_unpaid')) await syncPayment(id).catch((e) => console.error('Pix', id, e.message))
    return { ...(await tick()), purged: daily ? await purge() : 0 }
  })()
  if (daily) return res.json(await work)
  waitUntil(work.catch((e) => console.error('cron', e.message))); res.json({ ok: true }); await work.catch(() => {})
})
