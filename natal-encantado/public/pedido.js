// O token fica no fragmento (#) da URL: não vai para o servidor, logs nem referrer.
const token = location.hash.slice(1), box = document.getElementById('box'), title = document.getElementById('title')
const el = (t, x, p = {}) => Object.assign(document.createElement(t), { textContent: x }, p)
let last = ''
async function load() {
  const r = await fetch('api/orders', { headers: { 'x-order-token': token } }).catch(() => null)
  if (!r) { if (!last) box.replaceChildren(el('p', 'Sem conexão. Tentaremos de novo em instantes.')); return true }
  if (r.status === 404) { box.replaceChildren(el('p', 'Não encontramos este pedido. Confira se o link está completo.')); return false }
  if (!r.ok) return true
  const o = await r.json()
  const now = o.status + o.expired
  if (now === last) return o.status !== 'ready' && !o.expired
  last = now
  if (o.video) {
    title.textContent = 'O vídeo está pronto'
    box.replaceChildren(el('p', `Pedido ${o.code}. Assista antes de mostrar para a criança.`), el('video', '', { src: o.video.play, controls: true, playsInline: true }),
      el('a', 'Baixar vídeo', { href: o.video.download, className: 'cta', download: 'natal-encantado.mp4' }), el('p', 'Este link funciona por 30 dias após a entrega.', { style: 'margin-top:1rem' }))
    return false
  }
  title.textContent = o.label
  const parts = [el('p', `Pedido ${o.code}.`)]
  if (o.pix) parts.push(el('p', 'Pix copia e cola:'), el('textarea', '', { value: o.pix.code, readOnly: true, rows: 4, style: 'width:100%;margin-top:.5rem' }))
  if (o.paid && o.status !== 'refunded') parts.push(el('p', 'Esta página se atualiza sozinha. Você pode fechá-la e voltar por este mesmo link.'))
  box.replaceChildren(...parts)
  return !o.expired && !['cancelled', 'refunded'].includes(o.status)
}
const loop = async () => { if (document.hidden || await load()) setTimeout(loop, 10000) }
loop()
