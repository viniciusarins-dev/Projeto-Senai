import { buildScript, FALA_FIXA, PLANOS } from './roteiro.js'
import { initTracking, track } from './tracking.js'
const $ = (id) => document.getElementById(id)
const form = $('form'), FIELDS = ['childName', 'pronunciation', 'achievement', 'detail', 'message', 'email', 'adult']
const money = (c) => (c / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
const tier = () => form.elements.tier.value
// Só existe na aba em que o dono entrou no painel; permite o pedido de validação com vendas fechadas.
const owner = (() => { try { const t = sessionStorage.getItem('ne-admin'); return t ? { authorization: 'Bearer ' + t } : {} } catch { return {} } })()
let conf = null, token = null, timer = null, purchased = false
const el = (tag, text, props = {}) => Object.assign(document.createElement(tag), { textContent: text }, props)

// O arquivo só é baixado depois do toque; a capa já vem na página.
const demo = $('demo-video')
$('play').onclick = () => {
  $('play').hidden = true; $('demo').classList.add('on'); demo.controls = true; demo.focus()
  demo.play().catch(() => {}) // se o navegador barrar, os controles nativos continuam na tela
}

function preview() {
  const val = (id) => $(id).value.trim().replace(/\s+/g, ' '), t = tier(), premium = t === 'premium'
  const phrase = (id, ex) => val(id).replace(/^(que\s+)?você\s+/i, '').replace(/[.!]+$/, '') || ex
  document.querySelectorAll('[data-premium]').forEach((n) => (n.hidden = !premium))
  const text = buildScript({ tier: t, childName: val('childName') || 'Miguel', achievement: phrase('achievement', 'aprendeu a andar de bicicleta'),
    detail: premium && phrase('detail', 'cuida muito bem do seu irmãozinho'), message: premium && val('message') })
  $('preview').replaceChildren(el('mark', text), ' ' + FALA_FIXA)
  label()
}
function label() {
  if (!conf || form.dataset.busy) return
  const price = money(conf.prices[tier()]), open = conf.pix || conf.manual
  $('submit').disabled = !open
  $('submit').textContent = open ? (conf.pix ? `Pagar ${price} com Pix` : `Pedir por ${price}`) : 'As vendas abrem em breve'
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
  const b = $('submit'); form.dataset.busy = '1'; b.disabled = true; b.textContent = 'Criando pedido…'
  const body = { tier: tier(), ...Object.fromEntries(FIELDS.map((f) => [f, f === 'adult' ? $(f).checked : $(f).value])) }
  try {
    const r = await fetch('api/orders', { method: 'POST', headers: { 'content-type': 'application/json', ...owner }, body: JSON.stringify(body) })
    const o = await r.json()
    if (!r.ok) { showErrors(o.fields); $('form-error').textContent = o.error; return }
    token = o.token; form.hidden = true; $('pay').hidden = false; render(o); $('pay').focus()
    track('InitiateCheckout', { value: o.amountCents / 100, currency: 'BRL' }, o.code + '-c')
    if (!o.paid) timer = setInterval(poll, 5000)
  } catch { $('form-error').textContent = 'Sem conexão. Confira sua internet e tente de novo.' }
  finally { delete form.dataset.busy; label() }
})

try {
  conf = await (await fetch('api/config', { headers: owner })).json()
  document.querySelectorAll('[data-price]').forEach((n) => (n.textContent = money(conf.prices[n.dataset.price])))
  label()
  if (conf.deliveryText) { $('delivery').textContent = conf.deliveryText; $('faq-delivery').textContent = conf.deliveryText; $('hero-delivery').textContent = conf.deliveryText; $('hero-delivery').hidden = false }
  if (conf.whatsapp) {
    const href = `https://wa.me/${conf.whatsapp}?text=${encodeURIComponent('Olá! Tenho uma dúvida sobre o vídeo do Papai Noel.')}`
    document.querySelectorAll('[data-wa]').forEach((a) => { a.href = href; a.target = '_blank'; a.rel = 'noopener'; a.hidden = false })
    document.querySelector('[data-wa-box]').hidden = false
  }
  const s = $('support')
  if (conf.whatsapp || conf.supportEmail) { s.href = conf.whatsapp ? `https://wa.me/${conf.whatsapp}` : `mailto:${conf.supportEmail}`; s.hidden = false }
  $('seller').textContent = [conf.sellerName, conf.sellerDoc].filter(Boolean).join(', ')
  initTracking(conf.pixelId)
} catch { $('submit').textContent = 'Pedidos indisponíveis agora' }
