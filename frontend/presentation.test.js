import {chromium} from 'playwright'
import assert from 'node:assert/strict'
const browser=await chromium.launch({channel:'chrome'})
const base='http://127.0.0.1:'+(process.env.PORT||4173)
try{
 const p=await browser.newPage({reducedMotion:'reduce'})
 p.setDefaultTimeout(10000)
 const errors=[]
 p.on('pageerror',e=>errors.push(e.message))
 for(const width of [1440,768,390]){
  await p.setViewportSize({width,height:width===1440?1000:900})
  await p.goto(base+'/simulator?scenario=flood')
  await p.selectOption('.conditions select','south')
  await p.locator('.conditions input').first().fill('55')
  await p.click('button[type=submit]')
  await p.waitForSelector('.twin .map-pin')
  assert.equal(await p.locator('.twin .map-pin').count(),148)
  await p.locator('.event-track button').nth(12).click()
  assert.equal(await p.inputValue('input[type=range]'),'12')
  await p.getByRole('button',{name:'Present',exact:true}).click()
  await p.waitForSelector('.presenting')
  await p.getByRole('button',{name:'Exit presentation'}).click()
  await p.waitForSelector('.presenting',{state:'detached'})
  await p.evaluate(()=>window.scrollTo({top:0,behavior:"instant"}))
  await p.waitForTimeout(250)
  await p.screenshot({path:'../artifacts/'+width+'-flood.png',fullPage:true})
  assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth-innerWidth),0)
  await p.addScriptTag({path:'node_modules/axe-core/axe.min.js'})
  const issues=await p.evaluate(async()=> (await axe.run()).violations.map(v=>[v.id,v.nodes[0].target]))
  assert.deepEqual(issues,[])
  console.log(width,await p.innerText('.result-outcome'))
 }
 assert.deepEqual(errors,[])
}finally{await browser.close()}
