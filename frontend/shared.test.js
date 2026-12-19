import {chromium} from 'playwright'
import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {randomUUID} from 'node:crypto'

const username = randomUUID()
const reader = action => execFileSync(process.env.PYTHON || 'python',
  ['-m', 'app.readers', action, username], {cwd:'../backend', encoding:'utf8'}).trim()
const browser = await chromium.launch(process.env.CI ? {} : {channel:'chrome'})
try {
  const page = await browser.newPage({reducedMotion:'reduce'})
  page.setDefaultTimeout(8000)
  const errors = []
  page.on('pageerror', e => errors.push(e.message))
  await page.goto('http://127.0.0.1:'+(process.env.STAFF_PORT||8017)+'/dashboard?shared=1')
  const login = async key => {
    await page.getByLabel('Reader key').fill(key)
    await page.getByRole('button', {name:'Connect', exact:true}).click()
  }
  await login('invalid')
  await page.waitForSelector('[role=alert]')
  await login(reader('issue'))
  await page.waitForSelector('.facility-list button')
  assert.equal(await page.locator('.facility-list button').count(), 74)
  await page.getByRole('button',{name:'Forecast',exact:true}).click()
  await page.getByLabel('Forecast hospital').selectOption('1')
  await page.locator('.forecast .usage').waitFor()
  const demand=()=>page.locator('.forecast tbody tr').first().locator('td').nth(1).innerText()
  const before=Number(await demand())
  await page.getByRole('button',{name:'30 days',exact:true}).click()
  await page.locator('.forecast .usage').waitFor()
  assert.ok(Number(await demand())>before)
  await page.locator('.forecast tbody button').nth(2).click()
  assert.equal(await page.locator('.usage strong').innerText(),await page.locator('.forecast tbody button').nth(2).innerText())
  await page.getByLabel('Total shortage').fill('120')
  await page.getByRole('button',{name:'Find donors'}).click()
  await page.getByText('Read-only preview').waitFor()
  const table=await page.locator('.forecast .table-scroll').boundingBox()
  const sidebar=await page.locator('.forecast .usage').boundingBox()
  assert.ok(Math.abs(table.height-sidebar.height)<2)
  assert.ok(await page.locator('.forecast .table-scroll').evaluate(el=>el.scrollHeight>el.clientHeight))
  assert.equal(await page.locator('.planner .button-primary').count(),0)
  await page.getByRole('button',{name:'Hide forecast'}).click()
  await page.locator('.facility-list button').first().click()
  await page.locator('.donor-options button').first().click()
  assert.equal(await page.getByText('Apply demo transfer').count(), 0)
  assert.equal(await page.getByText('Reset inventory').count(), 0)
  await page.getByText('View inventory').click()
  assert.equal(await page.locator('tbody tr').count(), 50)
  await page.keyboard.press('Escape')
  await page.getByRole('button',{name:'3D network'}).click()
  await page.waitForSelector('.live-atlas canvas, .live-atlas .map-frame')
  await page.waitForSelector('.live-strip .connected')
  reader('revoke')
  await page.getByRole('button', {name:'Refresh',exact:true}).click()
  await page.waitForSelector('[role=alert]')
  assert.equal(await page.locator('.facility-list').count(), 0)
  assert.deepEqual(errors, [])
  console.log('Shared dashboard authentication, donor preview, inventory and revocation passed')
} finally {
  await browser.close()
  reader('revoke')
}
