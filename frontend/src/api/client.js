const key='needx:stock:v1'
let sample
const round=n=>Math.round(10*n)/10
const risk=d=>d<=3?'critical':d<=7?'warning':'safe'
function distance(a,b){
 const rad=Math.PI/180
 return 12742*Math.asin(Math.sqrt(Math.sin((a.lat-b.lat)*rad/2)**2+
 Math.cos(a.lat*rad)*Math.cos(b.lat*rad)*Math.sin((a.lon-b.lon)*rad/2)**2))
}
export function unpack(packed,fractions,size){
 const bytes=atob(packed)
 const rows=[]
 let pos=size*24
 function bit(){
  if(pos>=bytes.length*8)throw Error('Incomplete inventory')
  return bytes.charCodeAt(pos>>3)>>(pos++%8)&1
 }
 for(let i=0;i<size;i++){
  let sum=bytes.charCodeAt(i*3+2)
  const row=[fractions[i]??bytes.charCodeAt(i*3)*256+bytes.charCodeAt(i*3+1),sum]
  for(let j=1;j<7;j++){
   let u=0
   while(bit())u+=4
   u+=bit()+2*bit()
   const n=Math.round(sum/j)+((u>>1)^-(u&1))
   sum+=n
   row.push(n)
  }
  rows.push(row)
 }
 return rows
}
async function database(){
 sample??=(window.needxSample ? Promise.resolve({ok:true,json:()=>window.needxSample}) : fetch('/sample.json')).then(async response=>{
  if(!response.ok) throw Error('Sample inventory unavailable.')
  const {facilities,medicines,samples,values,rice,fractions}=await response.json()
  const meds=new Map(medicines.map(m=>[m.id,m]))
  const rows=(samples||(values||unpack(rice,fractions,facilities.length*medicines.length)).map((data,i)=>[facilities[Math.floor(i/medicines.length)].id,medicines[i%medicines.length].id,...data])).map(([id,mid,stock,...history],index)=>({
   index,id,mid,stock,...{name:meds.get(mid).name,unit:meds.get(mid).unit},
   demand:Math.max(1,history.reduce((v,n,i)=>v+n*[1,1,2,2,4,4,6][i],0)/20)
  }))
  const neighbors=new Map(facilities.map(f=>[f.id,facilities.filter(g=>g!==f)
   .map(g=>({...g,km:distance(f,g)})).sort((a,b)=>a.km-b.km)]))
  return {facilities,rows,neighbors,medicines}
 }).catch(error=>{sample=null;throw error})
 const db=await sample
 let saved={}
 try {
  const parsed=JSON.parse(localStorage.getItem(key)||'{}')
  if(parsed && typeof parsed==='object' && !Array.isArray(parsed)) {
   saved=Object.fromEntries(Object.entries(parsed).filter(([index,value])=>
    /^(0|[1-9]\d*)$/.test(index) && Number(index)<db.rows.length && Number.isFinite(value) && value>=0))
  }
 } catch { /* A damaged or unavailable browser store must not block the sample. */ }
 return {...db,rows:db.rows.map(r=>({...r,stock:saved[r.index]??r.stock})),saved}
}
export function resetInventory(){
 try { localStorage.removeItem(key) }
 catch { throw Error('Browser storage is unavailable. Allow site storage, then reset again.') }
}
const cover=r=>r.stock/r.demand
function snapshot(db,inventory=false){
 return db.facilities.map(f=>{
  const items=db.rows.filter(r=>r.id===f.id)
  const worst=items.reduce((a,b)=>cover(a)<=cover(b)?a:b)
  const d=cover(worst)
  return {...f,lng:f.lon,status:risk(d),stockout:d===0,criticalItem:worst.name,daysRemaining:round(d),
   critical_medicine:worst.name,lowest_days_remaining:round(d),
   full_inventory:inventory?Object.fromEntries(items.map(r=>[r.name,{stock:r.stock,unit:r.unit,days:round(cover(r))}])):undefined}
 })
}
function plan(db,id){
 const item=db.rows.filter(r=>r.id===id).reduce((a,b)=>cover(a)<=cover(b)?a:b)
 const units=Math.floor(item.demand*14)
 const stock=new Map(db.rows.filter(r=>r.mid===item.mid).map(r=>[r.id,r]))
 const options=db.neighbors.get(id).filter(f=>{
  const r=stock.get(f.id)
  return cover(item)<=7 && r.stock-units>=30*r.demand
 }).slice(0,3).map(f=>({donor_id:f.id,donor_name:f.name,distance_km:round(f.km),recommended_transfer_units:units}))
 return {medicine_needed:item.name,best_interventions:options}
}
export async function apiFetch(path,{body,signal}={}){
 const db=await database()
 signal?.throwIfAborted()
 if(path.startsWith('/network'))return {nodes:snapshot(db,!path.includes('false'))}
 if(path==='/alerts')return db.rows.filter(r=>cover(r)<=7).map(r=>({id:r.index,hospitalId:r.id,severity:risk(cover(r)),message:r.name+' · '+round(cover(r))+' days left'}))
 const id=Number(path.split('/').pop())
 if(path.startsWith('/recommendations/'))return plan(db,id)
 if(path.startsWith('/interventions/')){
  const {item,units,fromHospitalId}=JSON.parse(body)
  const p=plan(db,id)
  if(p.medicine_needed!==item||!p.best_interventions.some(o=>o.donor_id===fromHospitalId&&o.recommended_transfer_units===units))
   throw Error('Stock changed. Refresh and choose a new transfer.')
  for(const r of db.rows)if(r.name===item&&(r.id===id||r.id===fromHospitalId))db.saved[r.index]=r.stock+(r.id===id?units:-units)
  try { localStorage.setItem(key,JSON.stringify(db.saved)) }
  catch { throw Error('Transfer was not saved. Allow browser storage and try again.') }
  return
 }
 if(path!=='/simulate/compare')throw Error('Unknown sample data request.')
 const {scenario,seed,settings={}}=JSON.parse(body)
 if(!['oxygen','disruption','flood'].includes(scenario)||!Number.isInteger(seed)||seed<0||seed>2147483647)
  throw Error('Choose a valid scenario and a whole-number seed from 0 to 2147483647.')
 // Let the pending state paint before computing the paired model.
 await new Promise(resolve=>setTimeout(resolve,0))
 const {simulate}=await import('./model.js')
 signal?.throwIfAborted()
 return {scenario,seed,withoutTransfers:simulate(db,scenario,seed,false,snapshot,settings),withTransfers:simulate(db,scenario,seed,true,snapshot,settings),settings}
}

