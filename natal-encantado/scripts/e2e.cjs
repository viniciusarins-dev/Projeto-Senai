// Fluxo completo no navegador contra o servidor simulado. Uso: node scripts/e2e.cjs <mobile|desktop> <porta> <pasta>
const { chromium, devices } = require('playwright'), assert = require('node:assert/strict')
const [, , kind, port, dir] = process.argv, base = `http://localhost:${port}`
;(async () => {
  const b = await chromium.launch(), ctx = await b.newContext(kind === 'mobile' ? devices['iPhone 13'] : { viewport: { width: 1366, height: 850 } })
  const p = await ctx.newPage(), errs = []
  const ignore = /404|status of 422/ // demo ausente e validação provocada pelo teste
  p.on('console', (m) => m.type() === 'error' && !ignore.test(m.text()) && errs.push(m.text())); p.on('pageerror', (e) => errs.push(String(e)))
  const shot = (n, full) => p.screenshot({ path: `${dir}/${kind}-${n}.png`, fullPage: full })
  const noScroll = async () => assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'rolagem horizontal')
  await p.goto(base); await p.waitForFunction(() => /Pagar R\$/.test(document.getElementById('submit').textContent)); await p.evaluate(() => document.fonts.ready)
  await noScroll(); await shot('0-topo'); await shot('1-home', true)
  const fold = await p.evaluate(() => ({ alto: innerHeight, play: document.querySelector('#play svg').getBoundingClientRect().bottom, cta: document.querySelector('.hero .cta').getBoundingClientRect().bottom }))
  assert.ok(fold.play <= fold.alto, 'botão do vídeo fora da primeira tela'); assert.ok(fold.cta <= fold.alto, 'CTA fora da primeira tela')
  for (const a of await p.locator('[data-wa]').all()) { assert.ok(await a.isVisible()); assert.match(await a.getAttribute('href'), /^https:\/\/wa\.me\/\d+\?text=/) }
  await p.click('#play'); await p.waitForFunction(() => { const v = document.getElementById('demo-video'); return v.currentTime > .4 && !v.paused && v.videoWidth === 720 }, null, { timeout: 9000 }); await shot('1b-tocando')
  assert.equal(await p.isVisible('#play'), false); await p.evaluate(() => document.getElementById('demo-video').pause()); await noScroll()
  await p.click('.hero .cta'); await p.waitForFunction(() => Math.abs(document.getElementById('pedido').getBoundingClientRect().top) < 5)
  await p.click('#submit'); await p.waitForFunction(() => document.getElementById('e-childName').textContent)
  assert.equal(await p.evaluate(() => document.activeElement.id), 'childName'); await noScroll()
  await p.check('input[value=premium]'); await p.fill('#detail', 'cuida do irmão'); await p.fill('#childName', 'Kauê'); await p.fill('#pronunciation', 'Cauê'); await p.fill('#achievement', 'aprendeu a nadar'); await p.fill('#message', 'a vovó Lúcia está com saudade')
  await p.fill('#email', `${kind}@exemplo.test`); await p.check('#adult')
  assert.match(await p.textContent('#preview'), /Olá, Kauê!.*Soube que você aprendeu a nadar\. Também me contaram que você cuida do irmão\. A vovó Lúcia está com saudade\./)
  await p.click('#submit'); await p.waitForSelector('#pay textarea'); await noScroll(); await shot('2-pix')
  const link = await p.getAttribute('#pay a', 'href')
  await p.request.get(base + '/__pagar'); await p.waitForSelector('text=Pagamento confirmado', { timeout: 9000 })
  await p.request.get(base + '/__video-pronto')
  const adm = (data) => p.request.post(base + '/api/admin', { data, headers: { authorization: 'Bearer admin-token-de-teste-1234567890' } })
  const { orders } = await (await p.request.get(base + '/api/admin', { headers: { authorization: 'Bearer admin-token-de-teste-1234567890' } })).json()
  await p.goto(link); await p.waitForSelector('text=Conferindo'); assert.equal(await p.locator('video').count(), 0)
  await adm({ action: 'deliver', id: orders[0].id })
  await p.reload(); await p.waitForSelector('video'); await noScroll(); await shot('3-pronto')
  assert.ok(await p.evaluate(async () => { const r = await fetch(document.querySelector('video').src); return r.ok && (await r.blob()).size > 1000 }))
  await p.goto(base + '/admin.html'); await p.fill('#tk', 'admin-token-de-teste-1234567890'); await p.click('text=Entrar'); await p.waitForSelector('summary'); await noScroll(); await shot('4-painel')
  for (const u of ['privacidade', 'termos']) { await p.goto(`${base}/${u}.html`); await noScroll() }
  assert.deepEqual(errs, []); console.log(kind, 'OK: formulário, prévia, Pix, confirmação, entrega, painel, páginas legais'); await b.close()
})().catch((e) => { console.error(kind, 'FALHOU', e.message); process.exit(1) })
