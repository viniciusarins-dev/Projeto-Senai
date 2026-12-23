const $ = (i) => document.getElementById(i)
const el = (t, x, p = {}) => Object.assign(document.createElement(t), { textContent: x }, p)
let tk = sessionStorage.getItem('ne-admin') || ''
const ST = { awaiting_payment: 'Aguardando pagamento', review: 'Aprovar roteiro', queued: 'Na fila', submitting: 'Enviando à HeyGen', rendering: 'Gravando', checking: 'Conferir vídeo', ready: 'Pronto', needs_attention: 'Precisa de atenção', cancelled: 'Cancelado', refunded: 'Reembolsado' }
async function api(body) {
  const r = await fetch('api/admin', { method: body ? 'POST' : 'GET', headers: { authorization: 'Bearer ' + tk, 'content-type': 'application/json' }, body: body && JSON.stringify(body) })
  const j = await r.json(); if (!r.ok) throw Object.assign(new Error(j.error), { status: r.status }); return j
}
async function act(body, ask) {
  if (ask && !confirm(ask)) return
  try { const r = await api(body); $('msg').textContent = 'Feito.'; await load(); return r } catch (e) { $('msg').textContent = e.message }
}
async function load() {
  try {
    const d = await api(); sessionStorage.setItem('ne-admin', tk); $('login').hidden = true; $('tools').hidden = false
    const yn = (b) => (b ? 'sim' : 'não')
    $('sum').replaceChildren(
      el('p', `Pedidos pagos: ${d.paid}. Receita: R$ ${(d.revenue_cents / 100).toFixed(2).replace('.', ',')}. Gasto estimado na HeyGen: US$ ${Number(d.spend_usd).toFixed(2)} (teto diário US$ ${d.dailyBudgetUsd}). Tempo médio de entrega: ${d.avg_minutes ?? '—'} min.`),
      el('p', `Vendas abertas: ${yn(d.ready.vendas)}. Pix pronto: ${yn(d.ready.pix)}. HeyGen pronta: ${yn(d.ready.video)}.`))
    $('list').replaceChildren(...d.orders.map(card))
  } catch (e) { if (e.status === 401) { tk = ''; sessionStorage.removeItem('ne-admin'); $('login').hidden = false } $('msg').textContent = e.message }
}
function card(o) {
  const c = el('details', '', { style: 'border-bottom:1px solid var(--line);padding-block:.9rem', open: ['review', 'checking', 'needs_attention'].includes(o.status) })
  const s = el('summary', `${o.code} · ${o.tier === 'premium' ? 'Premium' : 'Encantado'} · ${ST[o.status]} · ${o.child_name}${o.flagged ? ' · texto sinalizado' : ''}`, { style: 'cursor:pointer;font-weight:650' })
  const t = el('textarea', '', { value: o.script, rows: 7, style: 'width:100%;margin-block:.6rem;font:inherit', readOnly: !['review', 'checking', 'needs_attention'].includes(o.status) }); t.setAttribute('aria-label', 'Roteiro')
  c.append(s, el('p', `${new Date(o.created_at).toLocaleString('pt-BR')} · ${o.email}${o.pronunciation ? ` · fala: ${o.pronunciation}` : ''} · tentativas: ${o.attempts}${o.duration_s ? ` · ${o.duration_s}s` : ''}${o.provider_video_id ? ` · vídeo ${o.provider_video_id}` : ''}`), t)
  if (o.last_error) c.append(el('p', o.last_error, { style: 'color:var(--err)' }))
  const b = (label, fn, solid) => { const x = el('button', label, { className: 'btn' + (solid ? ' solid' : ''), style: 'margin:.3rem .4rem 0 0' }); x.onclick = fn; c.append(x) }
  if (o.status === 'review') b('Aprovar e gravar', async () => { await act({ action: 'approve', id: o.id, script: t.value }); await act({ action: 'process' }) }, true)
  if (o.status === 'checking') {
    b('Assistir', async () => { const w = open('', '_blank'); const r = await api({ action: 'preview', id: o.id }); w.location = r.url })
    b('Aprovar e entregar', () => act({ action: 'deliver', id: o.id }, 'Você assistiu ao vídeo inteiro e o nome está certo?'), true)
    b('Refazer', () => act({ action: 'retry', id: o.id, script: t.value }, 'Refazer gera novo custo na HeyGen. Continuar?'))
  }
  if (o.status === 'needs_attention') b('Tentar de novo', () => act({ action: 'retry', id: o.id, script: t.value }, 'Reenviar pode gerar nova cobrança na HeyGen. Continuar?'), true)
  if (o.status === 'awaiting_payment') { b('Marcar como pago', () => act({ action: 'mark_paid', id: o.id }, `Confirma que o Pix do pedido ${o.code} caiu na conta?`), true); b('Cancelar', () => act({ action: 'cancel', id: o.id }, 'Cancelar este pedido?')) }
  if (['review', 'queued', 'needs_attention'].includes(o.status)) b('Usar vídeo feito na HeyGen', () => { const v = prompt('ID do vídeo na HeyGen:'); if (v) act({ action: 'attach_video', id: o.id, videoId: v.trim() }) })
  b('Copiar link do cliente', async () => { const r = await api({ action: 'link', id: o.id }); await navigator.clipboard.writeText(r.url).catch(() => prompt('Link:', r.url)); $('msg').textContent = 'Link copiado.' })
  return c
}
$('login').onsubmit = (e) => { e.preventDefault(); tk = $('tk').value.trim(); load() }
$('reload').onclick = load; $('run').onclick = () => act({ action: 'process' })
if (tk) load()
