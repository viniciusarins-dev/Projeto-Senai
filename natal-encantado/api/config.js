import { cfg, pixReady } from '../lib/config.js'
import { handler } from '../lib/http.js'
// Somente dados públicos. Nunca acrescente chaves aqui.
export default handler(['GET'], (req, res) => {
  const c = cfg()
  res.json({ priceCents: c.priceCents, pix: pixReady(c), manual: Boolean(c.salesOpen && c.whatsapp), whatsapp: c.salesOpen ? c.whatsapp : '',
    deliveryText: c.deliveryText, supportEmail: c.supportEmail, sellerName: c.sellerName, sellerDoc: c.sellerDoc, pixelId: c.pixelId })
})
