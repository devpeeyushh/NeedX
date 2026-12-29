import {chromium} from 'playwright'
import assert from 'node:assert/strict'
const browser=await chromium.launch({channel:'chrome'})
try{
 const p=await browser.newPage()
 const errors=[]
 p.on('pageerror',e=>errors.push(e.message))
 for(const width of [1440,798,768,390]){
  await p.setViewportSize({width,height:width===1440?900:width===798?732:844})
  await p.goto('http://127.0.0.1:'+(process.env.PORT||4173)+'/?replay=1')
  const sample=()=>p.locator('.particle-flow').evaluate(c=>c.getContext('2d').getImageData(c.width*.55,c.height*.14,160,100).data.reduce((a,b)=>a+b,0))
  await p.waitForTimeout(1500)
  const before=await sample()
  await p.waitForTimeout(250)
  assert.notEqual(before,await sample())
  if(width===798){
   for(const sel of ['.intro-copy p i','.intro-copy h1 i']){
    const glyph=p.locator(sel).nth(2)
    const box=await glyph.boundingBox()
    await p.mouse.move(box.x+box.width/2,box.y+box.height/2)
    await p.waitForTimeout(350)
    assert.ok((await glyph.boundingBox()).y<box.y-2)
   }
  }
  await p.screenshot({path:'../artifacts/flow-'+width+'.png'})
  await p.click('.flow-toggle')
  await p.waitForTimeout(150)
  const paused=await sample()
  await p.waitForTimeout(250)
  assert.equal(paused,await sample())
  console.log(width,'animation and pause OK')
 }
 await p.click('.entry')
await p.click('.directory a[href="/home"]')
 await p.waitForSelector('.story')
 assert.deepEqual(errors,[])
}finally{await browser.close()}
