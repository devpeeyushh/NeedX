// Run only against a disposable seeded database. Creates synthetic staff accounts.
import {chromium} from 'playwright'
import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {randomUUID} from 'node:crypto'

if(process.env.NEEDX_TEST_DB!=='1') throw Error('Set NEEDX_TEST_DB=1 for an isolated test database.')
const browser=await chromium.launch(process.env.CI?{}:{channel:'chrome'})
const base='http://127.0.0.1:'+(process.env.STAFF_PORT||8017)
const button=(page,name)=>page.getByRole('button',{name,exact:true})
const errors=[]
async function register(id,width,credentials={}){
  const context=await browser.newContext({viewport:{width,height:900},reducedMotion:'reduce'})
  const p=await context.newPage()
  p.on('pageerror',e=>errors.push(e.message))
  p.on('dialog',dialog=>dialog.accept())
  p.setDefaultTimeout(9000)
  const code=execFileSync(process.env.PYTHON||'python',['-m','app.staff',String(id)],{cwd:'../backend',encoding:'utf8'}).trim()
  await p.goto(base+'/staff')
  await button(p,'Register').click()
  await p.getByLabel('Email',{exact:true}).fill(credentials.email??randomUUID()+'@example.org')
  await p.getByLabel('Password',{exact:true}).fill(credentials.password??randomUUID())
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
export {browser,button,register,audit,errors,base}
