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
  const context=await browser.newContext({viewport:{width,height:900},reducedMotion:'reduce'})
  const p=await context.newPage()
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
  for(const [page,width] of [[a,1440],[a,768],[b,390]]){
    await page.setViewportSize({width,height:900})
    if(width!==768)await button(page,'Forecast').click()
    await page.locator('.forecast tbody tr').first().waitFor()
    assert.equal(await page.locator('.forecast tbody tr').count(),50)
    await audit(page,'forecast-'+width)
  }
  await a.setViewportSize({width:1440,height:900})
  await button(a,'Inventory').click()
  await button(b,'Inventory').click()
  await b.getByRole('button',{name:/Review anomalies/}).click()
  await b.getByText('Weekly usage spike',{exact:true}).waitFor()
  await button(b,'Inventory').click()
  await button(b,'Review gaps').click()
  assert.equal(await button(b,'7 days').getAttribute('aria-pressed'),'true')
  assert.ok(await b.getByLabel('Only projected gaps').isChecked())
  await b.locator('.forecast .status-critical').first().waitFor()
  assert.ok(await b.locator('.forecast .table-scroll').evaluate(el=>el.scrollWidth<=el.clientWidth))
  await button(b,'Find donors').click()
  await b.locator('.plan-leg').first().waitFor()
  await b.getByLabel('Match by').selectOption('nearest')
  assert.equal(await b.locator('.plan-leg').count(),0)
  await button(b,'Find donors').click()
  await b.locator('.plan-leg').first().waitFor()
  await b.locator('.forecast').screenshot({path:'../artifacts/forecast-mobile.png'})
  await b.locator('.planner .button-primary').click()
  await b.locator('.staff-line small').filter({hasText:'Plan '}).first().waitFor()
  for(const cancel of await b.getByRole('button',{name:'Cancel',exact:true}).all()){
    await button(b,'Cancel').first().click()
    await b.getByText('Saved and refreshed.').waitFor()
  }
  const map=await a.context().newPage()
  map.on('pageerror',e=>errors.push(e.message))
  map.setDefaultTimeout(15000)
  // Drop the first live connection and verify automatic resubscription.
  await map.addInitScript(()=>{
    const Native=window.WebSocket
    window.WebSocket=class extends Native {
      constructor(...args){super(...args);window.testSocket=this}
    }
  })
  await map.goto(base+'/staff?view=network')
  await map.waitForSelector('.live-atlas canvas, .live-atlas .map-frame')
  await map.waitForSelector('.live-strip .connected')
  await map.evaluate(()=>window.testSocket.close())
  await map.getByText('Reconnecting',{exact:true}).waitFor()
  await map.waitForSelector('.live-strip .connected')
  const transit=n=>map.getByText('In transit · '+n,{exact:true}).waitFor()
  await transit(0)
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
  await transit(1)
  await map.getByText('Udupi District Hub → Kundapura Taluk Hospital').waitFor()
  await map.locator('.atlas-panel').screenshot({path:'../artifacts/live-map.png'})
  await button(b,'Receive').first().click()
  await b.locator('.staff-line small').first().filter({hasText:'RECEIVED'}).waitFor()
  await a.locator('.staff-line small').first().filter({hasText:'RECEIVED'}).waitFor()
  await a.getByRole('button',{name:/Notifications/}).click()
  await a.locator('.live-notices li').filter({hasText:/Transfer #\d+ · received/}).waitFor()
  await transit(0)
  await map.getByLabel('Focus hospital').selectOption('1')
  const risk=label=>map.locator('.atlas-summary').filter({hasText:label}).waitFor()
  await risk('Stable')
  await button(a,'Inventory').click()
  for(const kind of ['usage','receipt']){
    await a.locator('.staff-form select:not([name])').selectOption('MED_01')
    await a.locator('[name=kind]').selectOption(kind)
    await a.locator('input[name=units]').fill('1740')
    await a.locator('input[name=note]').fill('Map integration test')
    await button(a,'Save change').click()
    await risk(kind==='usage'?'Critical':'Stable')
    if(kind==='usage'){
      await map.locator('.gap-alert').waitFor()
      await button(map,'Review gaps').click()
      await map.locator('.forecast .status-critical').waitFor()
      await map.getByText('High usage in 24 hours',{exact:true}).waitFor()
      assert.equal(await map.locator('.risk-line meter').getAttribute('value'),'100')
      await map.locator('.forecast').screenshot({path:'../artifacts/forecast.png'})
      await button(map,'3D network').click()
      await map.getByLabel('Focus hospital').selectOption('1')
      await map.locator('.gap-alert').waitFor()
    }else{
      await map.locator('.gap-alert').waitFor({state:'detached'})
    }
  }
  for(const width of [390,768,1440]){
    await map.setViewportSize({width,height:900})
    assert.equal(await map.evaluate(()=>document.documentElement.scrollWidth-innerWidth),0)
  }
  await button(b,'Sign out').click()
  await button(b,'Open workspace').waitFor()
  assert.deepEqual(errors,[])
  console.log('Hospital registration, stock history, approval, dispatch, receipt and logout passed.')
}finally{await browser.close()}
