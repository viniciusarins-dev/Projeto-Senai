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
  await noScroll(); await shot('1-home', true)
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
