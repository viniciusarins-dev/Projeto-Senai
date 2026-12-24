import { cfg } from './config.js'

/**
 * Trabalho longo (gravar, montar) depois da resposta.
 * Vercel: a própria função continua viva. Netlify: funções comuns param em 60 s, então a tarefa
 * vai para a função de segundo plano (até 15 min), que devolve 202 na hora.
 * `responder` envia a resposta ao cliente sem esperar o trabalho.
 */
export async function depois(task, run, responder = () => {}) {
  if (process.env.NE_HOST !== 'netlify') {
    const { waitUntil } = await import('@vercel/functions'), work = run().catch((e) => { console.error(task, e.message); return { erro: e.message } })
    waitUntil(work); responder()
    return work
  }
  const r = await fetch(`${process.env.NE_ORIGIN}/.netlify/functions/tarefa-background`, { method: 'POST', body: JSON.stringify({ task }),
    headers: { 'content-type': 'application/json', authorization: `Bearer ${cfg().cronSecret}` }, signal: AbortSignal.timeout(10000) }).catch((e) => ({ ok: false, status: e.name }))
  // Se falhar, o agendador do banco repete em até um minuto.
  if (!r.ok) console.error(task, 'segundo plano respondeu', r.status)
  responder()
  return { iniciado: r.ok }
}
