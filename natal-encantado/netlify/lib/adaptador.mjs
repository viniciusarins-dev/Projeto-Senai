// Liga as rotas existentes, escritas no formato (req, res), ao formato Request/Response do Netlify.
process.env.NE_HOST = 'netlify'
export async function adaptar(fn, request, context) {
  const url = new URL(request.url), headers = Object.fromEntries(request.headers)
  headers['x-forwarded-for'] = context?.ip || '' // o IP visto pelo Netlify, não o que o cliente declara
  let body
  if (request.method === 'POST') { try { body = JSON.parse(await request.text()) } catch { body = undefined } }
  const out = new Headers(); let status = 200, payload = ''
  const res = { headersSent: false, setHeader: (k, v) => out.set(k, v), status: (s) => { status = s; return res },
    json: (o) => { out.set('content-type', 'application/json; charset=utf-8'); payload = JSON.stringify(o); res.headersSent = true; return res } }
  await fn({ method: request.method, url: url.pathname + url.search, headers, query: Object.fromEntries(url.searchParams), body }, res)
  return new Response(payload, { status, headers: out })
}
