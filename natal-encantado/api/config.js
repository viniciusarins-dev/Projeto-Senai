import { cfg, pixReady } from '../lib/config.js'
import { handler, isOwner } from '../lib/http.js'
import { plans } from '../lib/capacidade.js'
// Somente dados públicos. Nunca acrescente chaves aqui.
export default handler(['GET'], async (req, res) => {
  const c = cfg(), owner = isOwner(req, c), pix = pixReady(c, owner)
  res.json({ prices: c.prices, premium: c.premiumOpen || owner, pix, plans: pix || c.salesOpen ? await plans(owner) : null, manual: Boolean(c.salesOpen && c.whatsapp), whatsapp: c.whatsapp,
    deliveryText: c.deliveryText, supportEmail: c.supportEmail, sellerName: c.sellerName, sellerDoc: c.sellerDoc, sellerAddress: c.sellerAddress, pixelId: c.pixelId })
})
