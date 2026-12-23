import { cfg } from '../lib/config.js'
import { handler, bearer, sameSecret } from '../lib/http.js'
import { tick, purge } from '../lib/worker.js'
export default handler(['GET', 'POST'], async (req, res) => {
  if (!sameSecret(bearer(req), cfg().cronSecret)) return res.status(401).json({ error: 'Não autorizado' })
  res.json({ ...(await tick()), purged: await purge() })
})
