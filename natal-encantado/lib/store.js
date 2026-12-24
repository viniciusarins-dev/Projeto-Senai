import { cfg } from './config.js'

// Toda mudança de estado é uma função SQL. Os testes injetam um Postgres embarcado (PGlite)
// e exercitam as mesmas funções usadas em produção.
let override = null
export const useStore = (s) => { override = s }

const call = async (path, init = {}) => {
  const c = cfg()
  if (!c.supabaseUrl || !c.supabaseKey) throw new Error('Supabase não configurado')
  const r = await fetch((c.cofre ? c.cofre + '/db' : c.supabaseUrl) + path, {
    ...init,
    headers: { apikey: c.supabaseKey, authorization: `Bearer ${c.supabaseKey}`, 'x-cofre-key': c.cofreKey, ...init.headers },
    signal: AbortSignal.timeout(60000),
  })
  if (!r.ok) throw new Error(`Supabase ${r.status} em ${path.split('?')[0]}`)
  const t = await r.text()
  return t ? JSON.parse(t) : null
}

const remote = {
  rpc: (fn, args = {}) => call(`/rest/v1/rpc/${fn}`, {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(args) }),
  // O arquivo vai direto ao storage por um endereço assinado de uso único.
  upload: async (path, bytes) => {
    const { url } = await call(`/storage/v1/object/upload/sign/ne-videos/${path}`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-upsert': 'true' }, body: '{}' })
    const r = await fetch(`${cfg().supabaseUrl}/storage/v1${url}`, { method: 'PUT', headers: { 'content-type': 'video/mp4', 'x-upsert': 'true' }, body: bytes, signal: AbortSignal.timeout(90000) })
    if (!r.ok) throw new Error(`Supabase ${r.status} no envio do vídeo`)
  },
  remove: (path) => call('/storage/v1/object/ne-videos', {
    method: 'DELETE', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ prefixes: [path] }) }),
  signedUrl: async (path, seconds, download) => {
    const { signedURL } = await call(`/storage/v1/object/sign/ne-videos/${path}`, {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ expiresIn: seconds }) })
    return `${cfg().supabaseUrl}/storage/v1${signedURL}${download ? '&download=natal-encantado.mp4' : ''}`
  },
}
export const store = new Proxy({}, { get: (_, k) => (override || remote)[k] })
