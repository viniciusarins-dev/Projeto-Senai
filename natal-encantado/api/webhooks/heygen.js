import { handler } from '../../lib/http.js'
import { tick } from '../../lib/worker.js'
// O corpo é ignorado de propósito: serve só de aviso. O estado vem da API da HeyGen,
// então um aviso forjado não consegue entregar nem trocar vídeo.
export default handler(['POST'], async (req, res) => { await tick(); res.json({ ok: true }) })
