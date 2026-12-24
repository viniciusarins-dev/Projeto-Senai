// Comprime o FFmpeg para dentro de assets/ (fora do git). Roda no build do Netlify.
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { brotliCompressSync, constants as c } from 'node:zlib'
import ffmpeg from 'ffmpeg-static'
const out = new URL('../assets/ffmpeg.br', import.meta.url)
if (!existsSync(out)) { const b = readFileSync(ffmpeg); writeFileSync(out, brotliCompressSync(b, { params: { [c.BROTLI_PARAM_QUALITY]: 9, [c.BROTLI_PARAM_LGWIN]: 24, [c.BROTLI_PARAM_SIZE_HINT]: b.length } })) }
console.log('ffmpeg.br', readFileSync(out).length)
