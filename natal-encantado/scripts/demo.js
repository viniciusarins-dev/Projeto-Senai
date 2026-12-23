// P01: vídeo demonstrativo real pela API da HeyGen, em etapas. Nada é cobrado sem --confirmar.
//   node scripts/demo.js vozes                       lista vozes masculinas idosas em português
//   node scripts/demo.js avatar   --confirmar        cria o Papai Noel por prompt
//   node scripts/demo.js look <look_id>              situação e imagem do avatar
//   node scripts/demo.js video <avatar> <voz> [vel]  estima o custo; com --confirmar, gera
//   node scripts/demo.js esperar <video_id>          aguarda, baixa e põe a trilha
import { mkdir, writeFile } from 'node:fs/promises'
import { addMusic } from '../lib/mix.js'

const SCRIPT = 'Ho, ho, ho! Olá, Miguel! Aqui é o Papai Noel, falando diretamente do Polo Norte! Soube que você aprendeu muitas coisas especiais neste ano e deixou sua família muito orgulhosa. Continue sendo essa criança carinhosa, curiosa e cheia de alegria. Meus duendes estão trabalhando bastante para preparar uma noite mágica. Desejo que você e toda a sua família tenham um Natal maravilhoso, cheio de amor, sorrisos e momentos inesquecíveis. Um grande abraço do Papai Noel! Ho, ho, ho! Feliz Natal, Miguel!'
const PROMPT = 'Original Santa Claus character, man in his late 60s, kind twinkling blue eyes looking straight into the camera, warm gentle smile, voluminous natural white beard and moustache with fine individual hairs, rosy cheeks, natural skin with visible pores and laugh lines, no retouching. Rich red velvet suit with thick white fur trim, red velvet hat sitting above the forehead, gold-rimmed glasses low on the nose. Front-facing medium close-up, head and shoulders centered, mouth fully visible. Luxurious Christmas study at night: decorated tree with warm golden lights, stone fireplace, dark green garlands, softly out of focus. Cinematic warm key light, soft rim light, photorealistic, 85mm lens, f/2. No text, no logos.'
const args = process.argv.slice(2), yes = args.includes('--confirmar'), [cmd, a, b, speed = '0.77'] = args.filter((x) => x !== '--confirmar')
async function api(path, body, headers = {}) {
  const r = await fetch('https://api.heygen.com' + path, { method: body ? 'POST' : 'GET', body: body && JSON.stringify(body),
    headers: { 'x-api-key': process.env.HEYGEN_API_KEY || 'definida-no-ambiente', 'content-type': 'application/json', ...headers } })
  const j = await r.json().catch(() => ({}))
  if (!r.ok) throw new Error(`HeyGen ${r.status}: ${JSON.stringify(j.error || j)}`)
  return j.data ?? j
}
const show = (o) => console.log(JSON.stringify(o, null, 2))
async function paid(route, body) {
  show({ estimativa: await api('/v3/pricing/estimate', { type: `POST ${route}`, body }).catch((e) => e.message) })
  if (!yes) return console.log('Nada foi gerado. Repita com --confirmar para gastar os créditos.')
  show(await api(route, body, { 'idempotency-key': crypto.randomUUID() }))
}
if (cmd === 'vozes') show(await api('/v3/models/audio/voices?type=public&language=pt&gender=male&age=old&limit=50'))
else if (cmd === 'avatar') await paid('/v3/avatars', { type: 'prompt', name: 'Papai Noel - Natal Encantado', prompt: PROMPT, aspect_ratio: '9:16' })
else if (cmd === 'look') show(await api('/v3/avatars/looks/' + a))
else if (cmd === 'video' && a && b) await paid('/v3/videos', { type: 'avatar', avatar_id: a, voice_id: b, script: SCRIPT, title: 'NE demo', resolution: '1080p', aspect_ratio: '9:16',
  engine: { type: 'avatar_iv' }, expressiveness: 'medium', motion_prompt: 'warm gentle nods, small friendly hand gestures, steady eye contact with the camera', voice_settings: { speed: Number(speed) } })
else if (cmd === 'esperar' && a) {
  const t0 = Date.now()
  for (;;) {
    const v = await api('/v3/videos/' + a)
    if (v.status === 'failed') throw new Error(v.failure_message)
    if (v.status === 'completed') {
      const dir = new URL('../public/media/', import.meta.url); await mkdir(dir, { recursive: true })
      const raw = Buffer.from(await (await fetch(v.video_url)).arrayBuffer())
      await writeFile(new URL('demo.mp4', dir), await addMusic(raw, v.duration))
      show({ video_id: a, duracao_s: v.duration, criado: v.created_at, concluido: v.completed_at, espera_neste_comando_s: (Date.now() - t0) / 1000 }); break
    }
    console.log(v.status); await new Promise((r) => setTimeout(r, 10000))
  }
} else console.log('Use: vozes | avatar | look <id> | video <avatar> <voz> [velocidade] | esperar <video>')
