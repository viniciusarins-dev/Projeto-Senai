import { buildScript } from './roteiro.js'
import { initTracking, track } from './tracking.js'
const $ = (id) => document.getElementById(id)
const form = $('form'), FIELDS = ['childName', 'pronunciation', 'achievement', 'message', 'email', 'adult']
const money = (c) => (c / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
let conf = null, token = null, timer = null, purchased = false
const el = (tag, text, props = {}) => Object.assign(document.createElement(tag), { textContent: text }, props)

// Vídeo de demonstração: só aparece se o arquivo real existir.
fetch('media/demo.mp4', { method: 'HEAD' }).then((r) => {
  if (!r.ok || !(r.headers.get('content-type') || '').startsWith('video')) return
  const v = el('video', '', { src: 'media/demo.mp4', poster: 'media/demo.jpg', controls: true, playsInline: true, preload: 'metadata' })
  v.setAttribute('aria-label', 'Vídeo de demonstração: Papai Noel fala com Miguel, uma criança fictícia')
  $('demo').replaceChildren(v)
}).catch(() => {})

function preview() {
  const val = (id) => $(id).value.trim().replace(/\s+/g, ' ')
  const name = val('childName') || 'Miguel', ach = val('achievement').replace(/^(que\s+)?você\s+/i, '').replace(/[.!]+$/, '') || 'aprendeu a andar de bicicleta'
  const msg = val('message')
  const text = buildScript({ childName: name, pronunciation: '', achievement: ach, message: msg })
  const marks = [name, ach.charAt(0).toLowerCase() + ach.slice(1), msg && msg.charAt(0).toUpperCase() + msg.slice(1)].filter(Boolean)
  const out = []; let i = 0
  while (i < text.length) {
    const hits = marks.map((m) => [text.indexOf(m, i), m]).filter(([p]) => p >= 0).sort((a, b) => a[0] - b[0] || b[1].length - a[1].length)
    if (!hits.length) break
    const [p, m] = hits[0]; out.push(text.slice(i, p), el('mark', m)); i = p + m.length
  }
  $('preview').replaceChildren(...out, text.slice(i))
}
form.addEventListener('input', preview); preview()

function showErrors(errs = {}) {
  let first
  for (const f of FIELDS) { $('e-' + f).textContent = errs[f] || ''; $(f).setAttribute('aria-invalid', String(Boolean(errs[f]))); if (errs[f]) first ||= $(f) }
  first?.focus()
}
const wa = (code) => `https://wa.me/${conf.whatsapp}?text=${encodeURIComponent(`Olá! Quero concluir o pedido ${code} do Natal Encantado.`)}`

function render(o) {
  const box = $('pay'), url = `${location.origin}/pedido.html#${token}`
  const link = el('a', 'página do seu pedido', { href: url })
  const keep = el('p', 'Guarde este link: '); keep.append(link)
  if (o.paid) {
    box.replaceChildren(el('h3', 'Pagamento confirmado'), el('p', `Pedido ${o.code}. ${o.label}.`), keep)
    if (!purchased) { purchased = true; track('Purchase', { value: o.amountCents / 100, currency: 'BRL' }, o.code) }
    clearInterval(timer); return
  }
  if (o.pix) {
    const area = el('textarea', '', { className: 'code', readOnly: true, rows: 4, value: o.pix.code }); area.setAttribute('aria-label', 'Código Pix copia e cola')
    const copy = el('button', 'Copiar código Pix', { className: 'cta', type: 'button' })
    copy.onclick = async () => { try { await navigator.clipboard.writeText(o.pix.code) } catch { area.select(); document.execCommand('copy') } copy.textContent = 'Código copiado' }
    const items = [el('h3', `Pague ${money(o.amountCents)} com Pix`), el('p', `Pedido ${o.code}. No aplicativo do seu banco, escaneie o QR Code ou use o Pix copia e cola.`)]
    if (o.pix.image) items.push(el('img', '', { src: 'data:image/png;base64,' + o.pix.image, alt: 'QR Code Pix' }))
    box.replaceChildren(...items, area, copy, el('p', 'Esta tela muda sozinha quando o pagamento for confirmado.', { style: 'margin-top:1rem' }), keep)
  } else {
    const items = [el('h3', `Pedido ${o.code} registrado`), el('p', conf.whatsapp ? 'Conclua o pagamento com nosso atendimento. Seu vídeo só começa a ser gravado depois dele.' : 'O Pix está indisponível agora. Tente novamente em alguns minutos.')]
    if (conf.whatsapp) items.push(el('a', 'Concluir pelo WhatsApp', { className: 'cta', href: wa(o.code), rel: 'noopener', style: 'margin-top:1rem' }))
    box.replaceChildren(...items, keep)
  }
}
async function poll() {
  if (document.hidden) return
  const r = await fetch('api/orders', { headers: { 'x-order-token': token } }).catch(() => null)
  if (r?.ok) { const o = await r.json(); if (o.paid) render(o) }
}

form.addEventListener('submit', async (e) => {
  e.preventDefault(); showErrors(); $('form-error').textContent = ''
  const b = $('submit'), label = b.textContent; b.disabled = true; b.textContent = 'Criando pedido…'
  const body = Object.fromEntries(FIELDS.map((f) => [f, f === 'adult' ? $(f).checked : $(f).value]))
  try {
    const r = await fetch('api/orders', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })
    const o = await r.json()
    if (!r.ok) { showErrors(o.fields); $('form-error').textContent = o.error; return }
    token = o.token; form.hidden = true; $('pay').hidden = false; render(o); $('pay').focus()
    track('InitiateCheckout', { value: o.amountCents / 100, currency: 'BRL' }, o.code + '-c')
    if (!o.paid) timer = setInterval(poll, 5000)
  } catch { $('form-error').textContent = 'Sem conexão. Confira sua internet e tente de novo.' }
  finally { b.disabled = false; b.textContent = label }
})

try {
  conf = await (await fetch('api/config')).json()
  const price = money(conf.priceCents), open = conf.pix || conf.manual
  document.querySelectorAll('[data-price]').forEach((n) => (n.textContent = price))
  $('submit').disabled = !open
  $('submit').textContent = open ? (conf.pix ? `Pagar ${price} com Pix` : 'Fazer pedido') : 'As vendas abrem em breve'
  if (conf.deliveryText) { $('delivery').textContent = conf.deliveryText; $('faq-delivery').textContent = conf.deliveryText }
  const s = $('support')
  if (conf.whatsapp || conf.supportEmail) { s.href = conf.whatsapp ? `https://wa.me/${conf.whatsapp}` : `mailto:${conf.supportEmail}`; s.hidden = false }
  $('seller').textContent = [conf.sellerName, conf.sellerDoc].filter(Boolean).join(', ')
  initTracking(conf.pixelId)
} catch { $('submit').textContent = 'Pedidos indisponíveis agora' }
