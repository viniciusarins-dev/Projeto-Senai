// Meta Pixel só após consentimento e só na página de venda. Nunca envia campos do formulário:
// autoConfig e correspondência avançada ficam desligados, e apenas value/currency são aceitos.
let on = false, waiting = []
const sent = (id) => { try { return localStorage.getItem('ne-ev-' + id) } catch { return null } }
const mark = (id) => { try { localStorage.setItem('ne-ev-' + id, '1') } catch {} }
const KEY = 'ne-consent'
const get = () => { try { return localStorage.getItem(KEY) } catch { return null } }
function load(id) {
  if (on) return; on = true
  const f = (window.fbq = function () { f.callMethod ? f.callMethod.apply(f, arguments) : f.queue.push(arguments) })
  window._fbq = f; f.push = f; f.loaded = true; f.version = '2.0'; f.queue = []
  document.head.append(Object.assign(document.createElement('script'), { async: true, src: 'https://connect.facebook.net/en_US/fbevents.js' }))
  f('set', 'autoConfig', false, id); f('init', id); f('track', 'PageView')
  waiting.splice(0).forEach((a) => track(...a))
}
export function initTracking(id) {
  if (!id) return
  const box = document.getElementById('consent'), prefs = document.getElementById('prefs')
  prefs.hidden = false; prefs.onclick = () => (box.hidden = false)
  box.querySelectorAll('button').forEach((b) => (b.onclick = () => {
    const yes = b.dataset.consent === 'yes'
    try { localStorage.setItem(KEY, yes ? 'yes' : 'no') } catch {}
    box.hidden = true
    if (yes) load(id); else if (on) location.reload()
  }))
  if (get() === 'yes') load(id); else if (get() !== 'no') box.hidden = false
}
/** Cada eventID sai uma vez por navegador; a Meta também descarta IDs repetidos. */
export function track(name, { value, currency }, eventID) {
  if (!on) { if (name === 'ViewContent' && !waiting.length) waiting.push([name, { value, currency }, eventID]); return }
  if (sent(eventID)) return
  mark(eventID); window.fbq('track', name, { value, currency }, { eventID })
}
