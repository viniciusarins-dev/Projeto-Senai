import { cfg } from '../lib/config.js'
import { handler, bearer, sameSecret } from '../lib/http.js'
import { store } from '../lib/store.js'
import { conferir, purge } from '../lib/worker.js'
import { depois } from '../lib/depois.js'
export default handler(['GET', 'POST'], async (req, res) => {
  // Duas origens: o cron diário da hospedagem e o agendador por minuto do Supabase.
  if (sameSecret(bearer(req), cfg().cronSecret)) return res.json({ ...(await conferir()), purged: await purge() })
  if (!(bearer(req) && await store.rpc('ne_cron_ok', { p_secret: bearer(req) }))) return res.status(401).json({ error: 'Não autorizado' })
  await depois('cron', conferir, () => res.json({ ok: true }))
})
