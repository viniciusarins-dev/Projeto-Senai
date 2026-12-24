import '../lib/adaptador.mjs'
import { cfg } from '../../lib/config.js'
import { sameSecret } from '../../lib/http.js'
import { tick, conferir } from '../../lib/worker.js'

export default async (request) => {
  if (!sameSecret((request.headers.get('authorization') || '').replace(/^Bearer /, ''), cfg().cronSecret)) return
  const { task } = await request.json().catch(() => ({}))
  const t = Date.now(), r = await (task === 'cron' ? conferir() : tick())
  console.log(task, JSON.stringify(r), `${Date.now() - t} ms`)
}
