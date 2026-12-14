import {chromium} from 'playwright'
import assert from 'node:assert/strict'
const browser=await chromium.launch({channel:'chrome'})
const base='http://127.0.0.1:'+(process.env.PORT||4173)
try{
 const page=await browser.newPage({reducedMotion:'reduce'})
 page.setDefaultTimeout(6000)
 async function check(name){
  await page.waitForTimeout(180)
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth),0)
  await page.screenshot({path:'../artifacts/'+name+'.png',fullPage:true})
  await page.addScriptTag({path:'node_modules/axe-core/axe.min.js'})
  const issues=await page.evaluate(async()=> (await axe.run()).violations.map(v=>[v.id,v.nodes[0].target,v.nodes[0].failureSummary]))
  console.log(name,issues)
  assert.deepEqual(issues,[])
 }
 for(const width of [1440,768,390,320]){
  await page.setViewportSize({width,height:900})
  await page.goto(base+'/dashboard')
  await page.getByRole('button',{name:'Dark mode'}).click()
  await page.reload()
  await page.waitForSelector('.workspace-dark .facility-list button')
  await page.locator('.facility-list button').first().click()
  await check(width+'-night-dashboard')
  if(width===1440){
   await page.click('.inventory-button')
   await check('night-inventory')
   await page.keyboard.press('Escape')
  }
  await page.goto(base+'/simulator?preview=12')
  await page.waitForSelector('.workspace-dark .result-outcome')
  await check(width+'-night-simulator')
  await page.goto(base+'/how-it-works')
  await page.waitForSelector('.workspace-dark .method-step')
  await check(width+'-night-methodology')
  await page.getByRole('button',{name:'Light mode'}).click()
  await page.waitForSelector('.theme-toggle:has-text("Dark mode")')
  assert.equal(await page.locator('.cursor-light').count(),0)
 }
}finally{await browser.close()}
