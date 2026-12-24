import { cfg, pixReady, videoReady } from '../lib/config.js'
import { handler, isOwner } from '../lib/http.js'
import { store } from '../lib/store.js'
import { tick, notify } from '../lib/worker.js'
import { depois } from '../lib/depois.js'

export default handler(['GET', 'POST'], async (req, res) => {
  const c = cfg()
  if (!isOwner(req, c)) return res.status(401).json({ error: 'Não autorizado' })
  if (req.method === 'GET') return res.json({ ...(await store.rpc('ne_admin_list')), ready: { pix: pixReady(c, true), video: videoReady(c), vendas: c.salesOpen }, dailyBudgetUsd: c.dailyBudget })

  const { action, id, script, videoId } = req.body || {}
  if (action === 'process') return res.json(await depois('tick', tick))
  if (!/^[0-9a-f-]{36}$/i.test(id || '')) return res.status(400).json({ error: 'Pedido inválido' })
  if (action === 'link') return res.json({ url: `${c.siteUrl}/pedido.html#${(await store.rpc('ne_get_order_by_id', { p_id: id }))?.token}` })
  if (action === 'preview') {
    const o = await store.rpc('ne_get_order_by_id', { p_id: id })
    return o?.video_path ? res.json({ url: await store.signedUrl(o.video_path, 1800) }) : res.status(404).json({ error: 'Vídeo ainda não montado' })
  }
  if (action === 'mark_paid') {
    const o = await store.rpc('ne_get_order_by_id', { p_id: id })
    if (!o) return res.status(404).json({ error: 'Pedido não encontrado' })
    const r = await store.rpc('ne_confirm_payment', { p_id: id, p_payment_id: null, p_amount: o.amount_cents, p_review_all: c.reviewAll, p_manual: true })
    if (r.changed) await depois('tick', tick)
    return res.json(r)
  }
  if (action === 'attach_video') { // vídeo criado à mão na HeyGen: entrega semiautomática
    if (!/^[\w-]{8,64}$/.test(videoId || '')) return res.status(400).json({ error: 'ID de vídeo inválido' })
    await store.rpc('ne_submitted', { p_id: id, p_video_id: videoId })
    return res.json(await depois('tick', tick))
  }
  const changed = await store.rpc('ne_admin_action', { p_id: id, p_action: action, p_script: String(script || '').slice(0, 900) || null })
  if (!changed) return res.status(409).json({ error: 'Ação não permitida no estado atual do pedido.' })
  if (action === 'deliver') await notify(await store.rpc('ne_get_order_by_id', { p_id: id }))
  res.json({ changed })
})
