import { execFile } from 'node:child_process'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { promisify } from 'node:util'
import { fileURLToPath } from 'node:url'
import ffmpeg from 'ffmpeg-static'

const MUSIC = fileURLToPath(new URL('../assets/trilha.m4a', import.meta.url))

/** Mistura a trilha (domínio público) em volume baixo, sem recodificar a imagem. */
export async function addMusic(bytes, duration) {
  const dir = await mkdtemp(join(tmpdir(), 'ne-')), a = join(dir, 'a.mp4'), b = join(dir, 'b.mp4')
  try {
    await writeFile(a, bytes)
    const fade = duration > 4 ? `,afade=t=out:st=${(duration - 2).toFixed(2)}:d=2` : ''
    await promisify(execFile)(ffmpeg, ['-v', 'error', '-i', a, '-i', MUSIC, '-filter_complex',
      `[1:a]volume=0.10,afade=t=in:d=1${fade}[m];[0:a][m]amix=inputs=2:duration=first:normalize=0,alimiter=limit=0.95[o]`,
      '-map', '0:v', '-map', '[o]', '-c:v', 'copy', '-c:a', 'aac', '-b:a', '160k', '-movflags', '+faststart', b], { timeout: 40000 })
    return await readFile(b)
  } finally { await rm(dir, { recursive: true, force: true }) }
}
