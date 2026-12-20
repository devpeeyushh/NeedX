import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {apiFetch,resetInventory,unpack} from './src/api/client.js'
globalThis.window={needxSample:JSON.parse(readFileSync('../site/sample.json'))}
assert.deepEqual(unpack(window.needxSample.rice,window.needxSample.fractions,3700),
 JSON.parse(readFileSync('../data/sample.json')).samples.map(row=>row.slice(2)))
const store=new Map()
globalThis.localStorage={getItem:k=>store.get(k),setItem:(k,v)=>store.set(k,v),removeItem:k=>store.delete(k)}
const network=async()=> (await apiFetch('/network')).nodes
const original=await network()
assert.equal(original.length,74)
assert.ok(original.every(f=>Object.keys(f.full_inventory).length===50))
const alert=(await apiFetch('/alerts'))[0]
const plan=await apiFetch('/recommendations/'+alert.hospitalId)
const {donor_id:fromHospitalId,recommended_transfer_units:units}=plan.best_interventions[0]
const item=plan.medicine_needed
const move=amount=>apiFetch('/interventions/'+alert.hospitalId,{body:JSON.stringify({fromHospitalId,item,units:amount})})
await assert.rejects(move(-1))
await move(units)
await assert.rejects(move(units))
const changed=await network()
const stock=(list,id)=>list.find(f=>f.id===id).full_inventory[item].stock
assert.equal(stock(original,fromHospitalId)-stock(changed,fromHospitalId),units)
assert.equal(stock(changed,alert.hospitalId)-stock(original,alert.hospitalId),units)
assert.ok(changed.find(f=>f.id===fromHospitalId).full_inventory[item].days>=30)
resetInventory()
assert.deepEqual(await network(),original)
for(const scenario of ['oxygen','disruption']){
 const run=()=>apiFetch('/simulate/compare',{body:JSON.stringify({scenario,seed:42})})
 const data=await run()
 assert.deepEqual(data,await run())
 assert.deepEqual(data.withTransfers.days[0],data.withoutTransfers.days[0])
 assert.equal(data.withoutTransfers.metrics.transfers,0)
 for(const result of [data.withTransfers,data.withoutTransfers]){
  assert.equal(result.days.length,31)
  const outages=result.days.slice(1).flatMap(d=>d.hospitals.filter(f=>f.stockout))
  assert.equal(result.metrics.hospitalDaysWithoutStock,outages.length)
  assert.equal(result.metrics.affectedHospitals,new Set(outages.map(f=>f.id)).size)
 }
}
assert.deepEqual(await network(),original)
store.set('needx:stock:v1','{broken')
assert.deepEqual(await network(),original)
store.set('needx:stock:v1',JSON.stringify({0:-10,1:'bad',2:null,999999:123}))
assert.deepEqual(await network(),original)
resetInventory()
await assert.rejects(apiFetch('/simulate/compare',{body:JSON.stringify({scenario:'unknown',seed:42})}))
await assert.rejects(apiFetch('/simulate/compare',{body:JSON.stringify({scenario:'oxygen',seed:-1})}))
await assert.rejects(apiFetch('/unknown'))
console.log('Inventory conservation, reserve, reset, reproducibility and paired metrics passed.')
