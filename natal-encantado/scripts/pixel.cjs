// Eventos do Meta Pixel contra o servidor simulado; o script da Meta é trocado por um gravador. Uso: node scripts/pixel.cjs <porta>
const { chromium, devices } = require('playwright'), assert = require('node:assert/strict')
const base = `http://localhost:${process.argv[2]}`
;(async () => {
  const b = await chromium.launch(), ctx = await b.newContext(devices['iPhone 13']), ev = []
  await ctx.exposeFunction('__ev', (a) => ev.push(a))
  await ctx.route('https://connect.facebook.net/**', (r) => r.fulfill({ contentType: 'text/javascript', body: 'const q=fbq.queue.splice(0);fbq.callMethod=(...a)=>__ev(a);q.forEach((a)=>__ev([...a]))' }))
  await ctx.route('**/api/config', async (r) => { const x = await r.fetch(); await r.fulfill({ response: x, json: { ...(await x.json()), pixelId: '1234567890' } }) })
  const p = await ctx.newPage(), n = (k) => ev.filter((a) => a[1] === k).length, settle = () => p.waitForTimeout(700)
  const ready = () => p.waitForFunction(() => !/Carregando/.test(document.getElementById('submit').textContent))
  await p.goto(base); await ready(); await p.locator('#pedido').scrollIntoViewIfNeeded(); await settle()
  assert.equal(ev.length, 0, 'nada antes do consentimento'); assert.equal(await p.isVisible('#consent'), true)
  await p.click('[data-consent=yes]'); await settle(); assert.deepEqual([n('PageView'), n('ViewContent')], [1, 1])
  await p.fill('#childName', 'Kauê'); await p.fill('#achievement', 'aprendeu a nadar'); await p.fill('#email', 'pixel@exemplo.test'); await p.check('#adult')
  await p.click('#submit'); await p.waitForSelector('#pay textarea'); await settle(); assert.equal(n('InitiateCheckout'), 1); assert.equal(n('Purchase'), 0, 'sem Purchase antes do pagamento')
  await p.reload(); await p.waitForSelector('#pay textarea'); await settle(); assert.equal(n('InitiateCheckout'), 1, 'recarregar não repete')
  await p.request.get(base + '/__pagar'); await p.waitForSelector('text=Pagamento confirmado', { timeout: 9000 }); await settle(); assert.equal(n('Purchase'), 1)
  await p.reload(); await ready(); await settle(); assert.equal(n('Purchase'), 1)
  const buy = ev.find((a) => a[1] === 'Purchase'); assert.deepEqual(buy[2], { value: 19.9, currency: 'BRL' }); assert.ok(buy[3].eventID)
  assert.doesNotMatch(JSON.stringify(ev), /Kauê|nadar|pixel@/)
  console.log('pixel OK', ev.map((a) => a[1]).join(' ')); await b.close()
})().catch((e) => { console.error('pixel FALHOU', e.message); process.exit(1) })
