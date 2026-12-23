import test from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import ffmpeg from 'ffmpeg-static'
import { addMusic } from '../lib/mix.js'

test('trilha entra baixa, sem mudar a duração nem recodificar a imagem', async () => {
  const d = mkdtempSync(join(tmpdir(), 'mix-')), a = join(d, 'a.mp4'), b = join(d, 'b.mp4')
  execFileSync(ffmpeg, ['-v', 'error', '-f', 'lavfi', '-i', 'testsrc=s=270x480:d=8', '-f', 'lavfi', '-i', 'anullsrc=r=48000:d=8', '-shortest', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', a])
  writeFileSync(b, await addMusic(readFileSync(a), 8))
  const hash = (f) => execFileSync(ffmpeg, ['-v', 'error', '-i', f, '-map', '0:v', '-c', 'copy', '-f', 'md5', '-']).toString()
  assert.equal(hash(a), hash(b))
  const mean = Number(/mean_volume: (-?[\d.]+)/.exec(spawnSync(ffmpeg, ['-i', b, '-af', 'volumedetect', '-vn', '-f', 'null', '-'], { encoding: 'utf8' }).stderr)[1])
  assert.ok(mean < -30 && mean > -60, `volume médio ${mean} dB`)
})
