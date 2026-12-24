// Cofre: guarda as chaves reais e repassa só as chamadas que o site usa.
// O site se identifica com COFRE_KEY; aqui fica apenas o SHA-256 dela.
const KEY_SHA256 = '74ba21c29aa3aa2b402a3bc2bb0d4c9175b89c42ddd21bf01a75f36da015e99e'
const env = (k) => (Deno.env.get(k) || '').trim()
const enc = new TextEncoder()
const hex = (b) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('')
const sha = async (s) => hex(await crypto.subtle.digest('SHA-256', enc.encode(s)))
const same = async (a, b) => (await sha(a)) === (await sha(b)) // compara resumos: o tempo não revela o valor
const json = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { 'content-type': 'application/json' } })
const dbKey = () => env('SUPABASE_SERVICE_ROLE_KEY') || JSON.parse(env('SUPABASE_SECRET_KEYS') || '{}').default || ''

const ROUTES = [
  { re: /^\/heygen(\/v3\/(models\/audio\/tts|videos))$/, m: 'POST', to: 'https://api.heygen.com', h: () => ({ 'x-api-key': env('HEYGEN_API_KEY') }) },
  { re: /^\/heygen(\/v3\/(users\/me|videos\/[\w-]+))$/, m: 'GET', to: 'https://api.heygen.com', h: () => ({ 'x-api-key': env('HEYGEN_API_KEY') }) },
  { re: /^\/mp(\/v1\/payments)$/, m: 'POST', to: 'https://api.mercadopago.com', h: () => ({ authorization: 'Bearer ' + env('MP_ACCESS_TOKEN') }) },
  { re: /^\/mp(\/v1\/payments\/\d+)$/, m: 'GET', to: 'https://api.mercadopago.com', h: () => ({ authorization: 'Bearer ' + env('MP_ACCESS_TOKEN') }) },
  { re: /^\/db(\/rest\/v1\/rpc\/ne_\w+|\/storage\/v1\/object\/(upload\/)?sign\/ne-videos\/[\w.-]+)$/, m: 'POST', to: env('SUPABASE_URL'), h: () => ({ apikey: dbKey(), authorization: 'Bearer ' + dbKey() }) },
  { re: /^\/db(\/storage\/v1\/object\/ne-videos)$/, m: 'DELETE', to: env('SUPABASE_URL'), h: () => ({ apikey: dbKey(), authorization: 'Bearer ' + dbKey() }) },
]

async function check() {
  const ok = (url, headers) => fetch(url, { headers }).then((r) => r.status, () => 0)
  const mp = env('MP_ACCESS_TOKEN')
  return {
    db: await fetch(env('SUPABASE_URL') + '/rest/v1/rpc/ne_unpaid', { method: 'POST', headers: { apikey: dbKey(), authorization: 'Bearer ' + dbKey(), 'content-type': 'application/json' }, body: '{}' }).then((r) => r.status),
    heygen: env('HEYGEN_API_KEY') ? await ok('https://api.heygen.com/v3/users/me', { 'x-api-key': env('HEYGEN_API_KEY') }) : 'falta',
    mp: mp ? await ok('https://api.mercadopago.com/users/me', { authorization: 'Bearer ' + mp }) : 'falta',
    mpProducao: mp.startsWith('APP_USR-'),
    mpWebhook: env('MP_WEBHOOK_SECRET') ? 'cadastrado' : 'falta',
  }
}

Deno.serve(async (req) => {
  if ((await sha(req.headers.get('x-cofre-key') || '')) !== KEY_SHA256) return json({ error: 'Não autorizado' }, 401)
  const path = new URL(req.url).pathname.replace(/^(\/functions\/v1)?\/cofre/, '')
  if (path === '/check') return json(await check())
  if (path === '/mp-assinatura' && req.method === 'POST') {
    const { manifest, v1 } = await req.json(), secret = env('MP_WEBHOOK_SECRET')
    if (!secret || !manifest || !v1) return json({ ok: false })
    const key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
    return json({ ok: await same(hex(await crypto.subtle.sign('HMAC', key, enc.encode(manifest))), String(v1)) })
  }
  const r = ROUTES.find((x) => x.m === req.method && x.re.test(path))
  if (!r) return json({ error: 'Rota não permitida' }, 404)
  const headers = { 'content-type': 'application/json', ...r.h() }
  for (const k of ['idempotency-key', 'x-idempotency-key', 'x-upsert']) if (req.headers.get(k)) headers[k] = req.headers.get(k)
  const up = await fetch(r.to + path.match(r.re)[1], { method: req.method, headers, body: req.method === 'GET' ? undefined : await req.text() })
  return new Response(up.status === 204 ? null : await up.text(), { status: up.status, headers: { 'content-type': up.headers.get('content-type') || 'application/json' } })
})
