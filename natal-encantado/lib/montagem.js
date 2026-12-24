import { execFile } from 'node:child_process'
import { mkdtemp, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { promisify } from 'node:util'
import { fileURLToPath } from 'node:url'
import { existsSync } from 'node:fs'
import { brotliDecompress } from 'node:zlib'

// O Netlify junta os módulos em netlify/functions/, um nível abaixo do endereço original.
const A = ['../assets/', '../../assets/'].map((p) => fileURLToPath(new URL(p, import.meta.url))).find((p) => existsSync(p + 'fixo.mp4')) || ''
const FIXO = 29, CARTAO = 3.6
// No Netlify o FFmpeg viaja comprimido, para caber no limite de tamanho da função.
let bin
const ffmpegBin = () => (bin ||= (async () => {
  const br = A + 'ffmpeg.br'
  if (!existsSync(br)) return (await import('ffmpeg-static')).default
  const out = join(tmpdir(), 'ffmpeg-ne')
  if (!existsSync(out)) { const t = `${out}.${process.pid}`; await writeFile(t, await promisify(brotliDecompress)(await readFile(br)), { mode: 0o755 }); await rename(t, out) }
  return out
})().catch((e) => { bin = null; throw e }))
const run = async (args, cwd) => promisify(execFile)(await ffmpegBin(), ['-nostdin', '-v', 'error', '-y', ...args], { cwd, timeout: 240000, maxBuffer: 1 << 22 })
/** Ganho para levar a voz ao volume do bloco fixo. Medido, porque o loudnorm de uma passada oscila. */
async function ganho(file) {
  const { stderr } = await promisify(execFile)(await ffmpegBin(), ['-nostdin', '-hide_banner', '-i', file, '-vn', '-af', 'ebur128', '-f', 'null', '-'], { timeout: 60000, maxBuffer: 1 << 24 })
  const i = Number([...stderr.matchAll(/^\s+I:\s+(-?[\d.]+) LUFS/gm)].at(-1)?.[1])
  return Number.isFinite(i) && i > -50 ? Math.max(-15, Math.min(15, -16 - i)) : 0
}
const X264 = ['-c:v', 'libx264', '-profile:v', 'high', '-level', '4.1', '-preset', 'veryfast', '-crf', '21', '-maxrate', '4500k', '-bufsize', '9000k', '-pix_fmt', 'yuv420p',
  '-r', '25', '-g', '50', '-video_track_timescale', '12800', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709']
const norm = 'setpts=PTS-STARTPTS,fps=25,settb=1/12800' // fps por último: o xfade exige taxa constante

const ass = (name) => `[Script Info]
ScriptType: v4.00+
PlayResX: 1080
PlayResY: 1920
WrapStyle: 0
[V4+ Styles]
Format: Name,Fontname,Fontsize,PrimaryColour,OutlineColour,BackColour,BorderStyle,Outline,Shadow,Alignment,MarginL,MarginR,MarginV
Style: F,Fraunces Natal,112,&H00E4F4FB,&H00102A3B,&H80000000,1,0,3,5,80,80,0
Style: N,Fraunces Natal,${name.length > 9 ? Math.max(84, Math.floor(1800 / name.length)) : 205},&H0078C8EE,&H00102A3B,&H80000000,1,0,3,5,80,80,0
[Events]
Format: Layer,Start,End,Style,Text
Dialogue: 0,0:00:00.15,0:00:09.00,F,{\\pos(540,830)\\fad(500,0)}Feliz Natal,
Dialogue: 0,0:00:00.45,0:00:09.00,N,{\\pos(540,1020)\\fad(600,0)}${name.replace(/[{}\\\r\n]/g, '')}!
`

/**
 * Trecho personalizado + bloco fixo + cartão com o nome. Só recodifica o que é novo;
 * o bloco fixo entra por cópia. Devolve o MP4 pronto e já comprimido.
 */
export async function montar(bytes, { childName, duration }) {
  if (!(duration > 2 && duration < 60)) throw new Error(`Duração inesperada: ${duration}`)
  const dir = await mkdtemp(join(tmpdir(), 'ne-')), p = (f) => join(dir, f)
  try {
    await writeFile(p('bruto.mp4'), bytes); await writeFile(p('c.ass'), ass(childName))
    const la = Math.floor((duration + 0.2) * 25) / 25, off = (duration - 0.35).toFixed(2), total = la + FIXO + CARTAO
    // Em sequência: com menos de um núcleo e 1 GB, o paralelo só gastaria mais memória.
    const g = await ganho(p('bruto.mp4'))
    await run(['-i', p('bruto.mp4'), '-t', '0.8', '-i', A + 'luzes.mp4', '-filter_complex',
        `[0:v]${norm},scale=1080:1920[a];[1:v]${norm}[b];[a][b]xfade=duration=0.3:offset=${off},tpad=stop_mode=clone:stop_duration=1,trim=0:${la},setpts=PTS-STARTPTS[v]`,
        '-map', '[v]', '-an', ...X264, p('a.mp4')])
    await run(['-ss', '0.6', '-t', String(CARTAO), '-i', A + 'luzes.mp4', '-vf', `${norm},eq=brightness=-0.10,ass=c.ass:fontsdir=${A}fontes,fade=t=out:st=${CARTAO - 0.5}:d=0.5`,
        '-an', ...X264, p('c.mp4')], dir)
    await writeFile(p('l.txt'), [p('a.mp4'), A + 'fixo.mp4', p('c.mp4')].map((f) => `file '${f}'`).join('\n'))
    await run(['-f', 'concat', '-safe', '0', '-i', p('l.txt'), '-i', p('bruto.mp4'), '-i', A + 'fixo-voz.m4a', '-i', A + 'trilha.m4a', '-filter_complex',
      `[1:a]volume=${g.toFixed(2)}dB,aresample=48000,aformat=channel_layouts=stereo[p];[2:a]adelay=${Math.round(la * 1000)}:all=1[f];` +
      `[3:a]volume=0.10,afade=t=in:d=1,afade=t=out:st=${(total - 2.5).toFixed(2)}:d=2.5[m];[p][f][m]amix=inputs=3:duration=longest:normalize=0,alimiter=limit=0.95,atrim=0:${total}[o]`,
      '-map', '0:v', '-map', '[o]', '-c:v', 'copy', '-c:a', 'aac', '-b:a', '160k', '-movflags', '+faststart', p('final.mp4')])
    return { bytes: await readFile(p('final.mp4')), duration: total }
  } finally { await rm(dir, { recursive: true, force: true }) }
}
