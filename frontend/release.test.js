import assert from 'node:assert/strict'
import { chromium } from 'playwright'
import { readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { gzipSync } from 'node:zlib'

const base = 'http://127.0.0.1:' + process.env.PORT
for (const route of ['/', '/explore', '/home', '/dashboard', '/dashboard/', '/simulator', '/how-it-works', '/sample.json']) {
  assert.equal((await fetch(base + route)).status, 200, route)
}
assert.equal((await fetch(base + '/missing.js')).status, 404)
assert.equal((await fetch(base + '/not-a-page')).status, 404)
const assets = readdirSync('../site').filter(file => /\.(js|css|json)$/.test(file))
const gzipBytes = assets.reduce((sum, file) => sum + gzipSync(readFileSync('../site/' + file)).length, 0)
assert.ok(gzipBytes < 350_000, 'All compressed scripts, styles and sample data stay below 350 kB including the lazy 3D renderer')

const browser = await chromium.launch({ channel: 'chrome' })
try {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' })
  await page.addInitScript(() => {
    window.layoutShift = 0
    new PerformanceObserver(list => {
      for (const entry of list.getEntries()) if (!entry.hadRecentInput) window.layoutShift += entry.value
    }).observe({ type: 'layout-shift', buffered: true })
  })
  await page.goto(base+'/home')
  await page.waitForSelector('.terrain canvas, .map-frame')
  await page.waitForTimeout(300)
  const performance = await page.evaluate(() => ({
    cls: window.layoutShift,
    fcpMs: window.performance.getEntriesByName('first-contentful-paint')[0]?.startTime,
    resources: window.performance.getEntriesByType('resource').length,
  }))
  assert.ok(performance.cls < 0.1)

  // Failed sample request offers a working retry.
  await page.route('**/sample.json', route => route.fulfill({ status: 503, body: 'Unavailable' }), { times: 1 })
  await page.goto(base + '/dashboard')
  await page.getByRole('button', { name: 'Retry', exact: true }).click()
  await page.waitForSelector('.facility-list button')
  await page.fill('[aria-label="Search hospitals"]', 'no matching facility xyz')
  await page.getByText('No matching hospitals.').waitFor()
  await page.fill('[aria-label="Search hospitals"]', '')
  await page.click('.facility-list button')
  await page.getByRole('button', { name: 'View inventory' }).click()
  await page.keyboard.press('Tab')
  assert.ok(await page.evaluate(() => !!document.activeElement.closest('dialog')))
  await page.keyboard.press('Escape')
  assert.match(await page.evaluate(() => document.activeElement.textContent), /View inventory/)

  // Storage failures must not be reported as a successful transfer.
  await page.evaluate(() => { Storage.prototype.setItem = () => { throw Error('blocked') } })
  await page.click('.donor-options button')
  await page.getByRole('button', { name: 'Apply demo transfer' }).click()
  await page.getByText('Transfer was not saved.', { exact: false }).waitFor()
  assert.equal(await page.locator('.success-text').count(), 0)

  await page.goto(base + '/simulator')
  await page.check('input[value="disruption"]')
  const start = Date.now()
  await page.click('button[type=submit]')
  await page.waitForSelector('.result-outcome')
  const comparisonMs = Date.now() - start
  await page.waitForTimeout(1000)
  assert.equal(await page.locator('input[type=range]').inputValue(), '0')
  for (const route of ['/', '/explore', '/home', '/dashboard', '/simulator', '/how-it-works']) {
    await page.goto(base + route)
    await page.waitForSelector('h1')
    await page.addStyleTag({ content: 'html { font-size: 200%; }' })
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), 0, route + ' text zoom')
  }
  const report = { viewport: '390×844, Chrome, local unthrottled', ...performance, comparisonMs, gzipBytes,
    checks: ['HTTP routes', '404 responses', 'retry', 'empty search', 'dialog keyboard and focus return',
      'blocked storage', 'reduced-motion playback', '200% text sizing', 'compressed asset budget'] }
  writeFileSync('../artifacts/performance.json', JSON.stringify(report, null, 2))
  console.log('Release checks passed', JSON.stringify(report))
} finally { await browser.close() }

