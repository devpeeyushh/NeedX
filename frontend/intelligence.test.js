import {browser,register,audit,button,errors} from './staff-browser.js'
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'

try{
  const page=await register(67,1440)
  page.setDefaultTimeout(15000)
  const click=name=>button(page,name).click()
  const panel=page.locator('.intel')
  async function open(){
    await click('3D network')
    await click('Supply intelligence')
    await panel.getByText(/All supplies ·/).waitFor()
  }
  await open()
  await page.getByLabel('Supply question').fill('Which hospitals will run out of oxygen in seven days?')
  await click('Ask')
  await panel.getByText(/Oxygen .*projected gaps/).waitFor()
  await click('Preview transfers')
  await button(page,'Compare nearest').waitFor()
  await panel.locator('.terrain canvas,.map-frame svg').first().waitFor()
  for(const width of [1440,768,390]){
    await page.setViewportSize({width,height:1050})
    if(width===768)await click('Dark mode')
    await panel.evaluate(el=>window.scrollBy({top:el.getBoundingClientRect().top-78,behavior:'instant'}))
    await audit(page,'intelligence-'+width)
  }
  await click('Compare nearest')
  await button(page,'Compare fewest donors').waitFor()
  for(const type of ['PDF','CSV']){
    const wait=page.waitForEvent('download')
    await click('Download '+type)
    const file=await wait
    assert.ok(file.suggestedFilename().endsWith('.'+type.toLowerCase()))
    const content=await readFile(await file.path())
    assert.ok(content.toString().includes(type==='PDF'?'%PDF':'Regional readiness'))
    if(!process.env.CI)await file.saveAs('../artifacts/'+file.suggestedFilename())
  }
  await click('Send for donor approval')
  await page.locator('.staff-line small').filter({hasText:'PENDING'}).first().waitFor()
  await open()
  await panel.locator('summary').click()
  await panel.locator('details').getByText(/units · pending/).first().waitFor()
  assert.deepEqual(errors,[])
  console.log('Forecast questions, previews, reports, responsive audits and decision history passed.')
}finally{await browser.close()}
