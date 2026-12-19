// Run only against a disposable seeded database. Creates two synthetic accounts.
import {chromium} from 'playwright'
import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {randomUUID} from 'node:crypto'

if(process.env.NEEDX_TEST_DB!=='1') throw Error('Set NEEDX_TEST_DB=1 for an isolated test database.')
const browser=await chromium.launch(process.env.CI?{}:{channel:'chrome'})
const base='http://127.0.0.1:'+(process.env.STAFF_PORT||8017)
const button=(page,name)=>page.getByRole('button',{name,exact:true})
const errors=[]
async function register(id,width){
  const p=await browser.newPage({viewport:{width,height:900},reducedMotion:'reduce'})
  p.on('pageerror',e=>errors.push(e.message))
  p.on('dialog',dialog=>dialog.accept())
  p.setDefaultTimeout(9000)
  const code=execFileSync(process.env.PYTHON||'python',['-m','app.staff',String(id)],{cwd:'../backend',encoding:'utf8'}).trim()
  await p.goto(base+'/staff')
  await button(p,'Register').click()
  await p.getByLabel('Email',{exact:true}).fill(randomUUID()+'@example.org')
  await p.getByLabel('Password',{exact:true}).fill(randomUUID())
  await p.getByLabel('Invitation code').fill(code)
  await button(p,'Create account').click()
  await p.waitForSelector('.staff-grid table')
  await p.waitForSelector('.live-strip .connected')
  assert.equal(await p.locator('tbody tr').count(),50)
  return p
}
async function audit(p,width){
  await p.addScriptTag({path:'node_modules/axe-core/axe.min.js'})
  assert.deepEqual(await p.evaluate(async()=> (await axe.run()).violations.map(v=>[v.id,v.nodes[0].target])),[])
  assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth-innerWidth),0)
  await p.screenshot({path:'../artifacts/staff-'+width+'.png'})
}
try{
  const a=await register(1,1440),b=await register(2,390)
  await audit(a,1440)
  await a.setViewportSize({width:768,height:1000})
  await audit(a,768)
  await a.setViewportSize({width:1440,height:900})
  await b.click('.theme-toggle')
  await audit(b,390)
  await button(b,'Team').click()
  await button(b,'Generate invitation').click()
  await b.getByLabel('One-time code').waitFor()
  await a.locator('input[name=units]').fill('4')
  await a.locator('input[name=note]').fill('Training receipt')
  await button(a,'Save change').click()
  await a.getByText('Saved and refreshed.').waitFor()
  await button(a,'History').click()
  await a.getByText('Training receipt').first().waitFor()
  await button(b,'Transfers').click()
  await b.locator('[name=donor]').selectOption('1')
  await b.locator('input[name=units]').fill('4')
  await button(b,'Send request').click()
  await b.getByText('Saved and refreshed.').waitFor()
  await button(a,'Transfers').click()
  await a.locator('.live-strip [role=status]').filter({hasText:'pending'}).waitFor()
  await button(a,'Approve').first().click()
  await button(a,'Dispatch').first().click()
  await a.locator('.staff-line small').first().filter({hasText:'DISPATCHED'}).waitFor()
  await b.locator('.live-strip [role=status]').filter({hasText:'dispatched'}).waitFor()
  await button(b,'Receive').first().click()
  await b.locator('.staff-line small').first().filter({hasText:'RECEIVED'}).waitFor()
  await a.locator('.staff-line small').first().filter({hasText:'RECEIVED'}).waitFor()
  await a.getByRole('button',{name:/Notifications/}).click()
  await a.locator('.live-notices li').filter({hasText:/Transfer #\d+ · received/}).waitFor()
  await button(b,'Sign out').click()
  await button(b,'Open workspace').waitFor()
  assert.deepEqual(errors,[])
  console.log('Hospital registration, stock history, approval, dispatch, receipt and logout passed.')
}finally{await browser.close()}
