import { waitUntil } from '@vercel/functions'
import { handler } from '../../lib/http.js'
import { tick } from '../../lib/worker.js'
// O corpo é ignorado de propósito: serve só de aviso. O estado vem da API da HeyGen,
// então um aviso forjado não consegue entregar nem trocar vídeo.
export default handler(['POST'], async (req, res) => {
  // A HeyGen espera só 5 s; a montagem continua depois da resposta.
  const work = tick().catch((e) => console.error('tick', e.message))
  waitUntil(work); res.json({ ok: true }); await work
})
