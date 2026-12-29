import {chromium} from 'playwright'
import assert from 'node:assert/strict'
import {mkdirSync} from 'node:fs'
mkdirSync('../artifacts',{recursive:true})
const browser=await chromium.launch({channel:'chrome'})
const page=await browser.newPage({reducedMotion:'reduce'})
const base='http://127.0.0.1:'+(process.env.PORT||4173)
page.setDefaultTimeout(5000)
const failures=[]
page.on('pageerror',e=>failures.push(e.message))
page.on('requestfailed',r=>{if(r.failure()?.errorText!=='net::ERR_ABORTED')failures.push(r.url()+': '+r.failure()?.errorText)})
try{
await page.goto(base,{timeout:10000})
for(const width of [1440,768,390,320,1024,1920]){
 await page.setViewportSize({width,height:900})
 for(const path of ['/','/explore','/home','/dashboard','/simulator','/how-it-works']){
 await page.goto(base+path)
 await page.waitForSelector('h1')
 if(path==='/home')await page.waitForSelector('.terrain canvas, .map-frame')
 if(path==='/dashboard'){
 await page.click('.facility-list button')
 await page.click('text=View inventory')
 assert.equal(await page.locator('tbody tr').count(),50)
 await page.keyboard.press('Escape')
 await page.click('.donor-options button')
 await page.click('[aria-label="Zoom in"]')
 await page.click('[aria-label="Reset map"]')
 await page.click('text=Apply demo transfer')
 await page.waitForSelector('.success-text')
 assert.equal(await page.evaluate(()=>Object.keys(JSON.parse(localStorage.getItem('needx:stock:v1'))).length),2)
 await page.reload()
 await page.waitForSelector('.facility-list button')
 page.once('dialog',d=>d.accept())
 await page.click('text=Reset inventory')
 assert.equal(await page.evaluate(()=>localStorage.getItem('needx:stock:v1')),null)
 }
 if(path==='/simulator'){
 for(const id of ['oxygen','disruption']){
 await page.check('input[value="'+id+'"]')
 await page.click('button[type=submit]')
 await page.waitForSelector('.result-outcome')
 assert.equal(await page.locator('input[type=range]').inputValue(),'0')
 console.log(id,await page.innerText('.result-outcome'))
 await page.locator('input[type=range]').press('End')
 await page.locator('.segmented button').last().click()
 await page.selectOption('.hospital-select select','1')
 }}
 await page.waitForTimeout(150)
 await page.screenshot({path:'../artifacts/'+width+'-'+(path.slice(1)||'intro')+'.png',fullPage:path!=='/home'})
 const overflow=await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth)
 await page.addScriptTag({path:'node_modules/axe-core/axe.min.js'})
 const issues=await page.evaluate(async()=> (await axe.run()).violations.map(v=>[v.id,v.nodes.length,v.nodes[0].target,v.nodes[0].failureSummary.slice(0,150)]))
 console.log(width,path,overflow,JSON.stringify(issues));assert.equal(overflow,0);assert.deepEqual(issues,[])
 }
}
assert.deepEqual(failures,[],'No runtime or network failures')
}finally{await browser.close()}


