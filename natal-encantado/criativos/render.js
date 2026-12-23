// node criativos/render.js <1|2|3>  → criativos/saida/criativo-N.mp4 e criativos/thumbs/thumb-N.png
import { createRequire } from 'node:module'
import { spawn, execFileSync } from 'node:child_process'
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
const require = createRequire(import.meta.url), { chromium } = require('playwright')
const here = new URL('.', import.meta.url).pathname, demo = join(here, 'originais/trecho-miguel.mp4'), FPS = 30
const cta = { bg: 'red', html: '<div class="k">Vídeo personalizado</div><div class="price">R$ 19,90</div><div class="h" style="font-size:78px">Você escreve e lê a fala antes de pagar</div><div class="cta">Crie o vídeo agora</div>' }
const S = {
  1: { needsDemo: true, dur: 17, cut: 10.86, thumb: 3, scenes: [{ at: 0, bg: 'video' }, { at: 10.86, ...cta }],
    caps: [[0.45, 1.9, 'Ho, ho, ho!'], [2.1, 3.25, 'Olá, Miguel!'], [3.35, 4.95, 'Aqui é o Papai Noel!'], [5.05, 6.6, 'Soube que você aprendeu'], [6.6, 8.7, 'a andar de bicicleta.'], [9, 10.86, 'Que orgulho, Miguel!']] },
  2: { dur: 20, thumb: 1.6, scenes: [
    { at: 0, bg: 'green', cover: true, html: '<div class="h">Um dia ela vai parar de <span class="i">acreditar.</span></div>' },
    { at: 3.4, bg: 'green', html: '<div class="h">Mas este Natal ainda é <span class="i">dela.</span></div>' },
    { at: 6.6, bg: 'red', html: '<div class="k">O Papai Noel diz o nome dela</div><div class="paper">“Olá, <b>Helena</b>! Soube que você <b>aprendeu a andar de bicicleta</b>.”</div>' },
    { at: 11.4, bg: 'red', html: '<div class="h">Só você sabe o que <span class="i">ele precisa dizer.</span></div>' },
    { at: 14.8, ...cta }] },
  3: { dur: 17, thumb: 1.4, scenes: [
    { at: 0, bg: 'red', cover: true, html: '<div class="h">O Natal chegou e falta <span class="i">aquele presente?</span></div>' },
    { at: 3.2, bg: 'green', html: '<div class="h">Sem loja.</div><div class="h">Sem frete.</div><div class="h i">Sem embrulho.</div>' },
    { at: 6.4, bg: 'green', html: '<div class="k">Um vídeo do Papai Noel só para ela</div><div class="paper">“Olá, <b>Theo</b>! Aqui é o Papai Noel, falando diretamente do Polo Norte!”</div>' },
    { at: 11.4, ...cta }] },
}
const n = process.argv[2], spec = S[n]
if (!spec) throw new Error('Use 1, 2 ou 3')
if (spec.needsDemo && !existsSync(demo)) { console.error('Criativo 1 exige o vídeo real em criativos/originais/trecho-miguel.mp4. Nada foi gerado.'); process.exit(2) }
const tmp = mkdtempSync(join(tmpdir(), 'ne-')), wav = join(tmp, 't.wav'), out = join(here, `saida/criativo-${n}.mp4`)
execFileSync(process.env.PYTHON || 'python3', [join(here, 'trilha.py'), wav, String(spec.dur)])
if (spec.needsDemo) execFileSync('ffmpeg', ['-v', 'error', '-i', demo, '-t', String(spec.cut), '-vf', `fps=${FPS},scale=1080:1920:force_original_aspect_ratio=increase,crop=1080:1920`, join(tmp, '%04d.jpg')])
const audio = spec.needsDemo
  ? ['-i', wav, '-i', demo, '-filter_complex', `[1:a]volume='if(lt(t,10.6),.10,.45)':eval=frame[m];[2:a]apad[v];[m][v]amix=inputs=2:duration=first:normalize=0,alimiter=limit=.95[a]`]
  : ['-i', wav, '-filter_complex', '[1:a]loudnorm=I=-17:TP=-1.5[a]']
const ff = spawn('ffmpeg', ['-v', 'error', '-y', '-f', 'image2pipe', '-c:v', 'mjpeg', '-framerate', String(FPS), '-i', '-', ...audio, '-map', '0:v', '-map', '[a]',
  '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '19', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '160k', '-ar', '48000', '-movflags', '+faststart', '-t', String(spec.dur), out], { stdio: ['pipe', 'inherit', 'inherit'] })
const done = new Promise((ok, no) => ff.on('close', (c) => (c ? no(new Error('ffmpeg ' + c)) : ok())))
const b = await chromium.launch(), p = await b.newPage({ viewport: { width: 1080, height: 1920 } })
await p.goto('file://' + join(here, 'cena.html')); await p.evaluate(() => Promise.all(['560 20px Fraunces', 'italic 560 20px Fraunces', '650 20px Figtree'].map((f) => document.fonts.load(f))))
for (let i = 0; i < spec.dur * FPS; i++) {
  const t = i / FPS
  if (spec.needsDemo && t < spec.cut && existsSync(join(tmp, String(i + 1).padStart(4, '0') + '.jpg'))) await p.evaluate(async (s) => { const v = document.getElementById('vid'); v.src = s; await v.decode() }, 'data:image/jpeg;base64,' + readFileSync(join(tmp, String(i + 1).padStart(4, '0') + '.jpg'), 'base64'))
  await p.evaluate(([s, t]) => draw(s, t), [spec.scenes, t])
  if (spec.caps) await p.evaluate((x) => { const c = document.getElementById('cap'); c.className = 'cap'; c.textContent = x }, spec.caps.findLast(([a, b]) => t >= a && t < b)?.[2] || '')
  const shot = await p.screenshot({ type: 'jpeg', quality: 93 })
  if (!ff.stdin.write(shot)) await new Promise((r) => ff.stdin.once('drain', r))
  if (i === Math.round((spec.thumb ?? 2) * FPS)) await p.screenshot({ path: join(here, `thumbs/thumb-${n}.png`) })
}
ff.stdin.end(); await done; await b.close(); rmSync(tmp, { recursive: true })
console.log(out)
