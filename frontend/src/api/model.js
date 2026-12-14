// Independent seeded streams keep demand and supply draws paired across policies.
function stream(seed){
 let s=seed>>>0
 return (lo,hi)=>{
  s=(Math.imul(s,1664525)+1013904223)>>>0
  const u=s/4294967296
  return lo===undefined?u:lo+Math.floor(u*(hi-lo+1))
 }
}
export function simulate(db,scenario,seed,share,snapshot,settings={}){
 const flood=scenario==='flood'
 const affectedZone=new Set(db.facilities.filter(f=>flood&&(settings.zone==='south'?f.lat<13.25:f.lat>=13.25)).map(f=>f.id))
 const delay=Math.min(14,Math.max(0,Math.round(Number(settings.delay)||0)))
 const loss=Math.min(90,Math.max(0,Number(settings.loss??40)))
 const disrupted=scenario==='disruption'
 const reorder=stream(seed^0xa19b), demand=stream(seed^0x35c2)
 const groups=db.medicines.filter(m=>flood||disrupted||m.id==='MED_30').map(m=>{
  const items=db.rows.filter(r=>r.mid===m.id).map(r=>({...r,
   stock:flood?(affectedZone.has(r.id)?Math.floor(r.stock*(1-loss/100)):r.stock):disrupted?r.stock:Math.min(r.stock,r.demand*([0,2,1,4][r.id]??Infinity)),threshold:reorder(15,25)}))
  const strain=Math.min(1,items.filter(r=>r.stock<=7*r.demand).length*.8+(disrupted?.3:0))
  const lookup=new Map(items.map(r=>[r.id,r]))
  for(const r of items){
   r.near=db.neighbors.get(r.id).map(f=>({km:f.km,item:lookup.get(f.id)}))
   if(r.stock>7*r.demand&&r.stock<=r.threshold*r.demand)order(r,0,strain)
  }
  return {items,strain}
 })
 function order(r,day,strain){
  const rand=stream(seed^Math.imul(r.index+1,0x85ebca6b)^Math.imul(day+1,0xc2b2ae35))
  const lead=rand(3,5)+Math.floor(strain*rand(5,10))+(disrupted?rand(2,4):0)
  const qty=rand(25,30)-Math.floor(strain*rand(20,25))
  r.qty=Math.max(2,Math.floor(qty*(disrupted?.7+.2*rand():1)))
  r.arrival=(day?day+lead:rand(1,lead))+((disrupted||affectedZone.has(r.id))?delay:0)
 }
 const state={facilities:db.facilities,rows:groups.flatMap(g=>g.items)}
 const days=[{day:0,hospitals:snapshot(state),events:[]}]
 const affected=new Set()
 let transfers=0,hospitalDaysWithoutStock=0
 for(let day=1;day<=30;day++){
  const events=[]
  for(const {items,strain} of groups){
   for(const r of items)if(r.arrival===day){
    r.stock+=r.qty*r.demand
    r.arrival=null
    events.push({type:'delivery',f_id:r.id,qty:r.qty,medicine:r.name})
   }
   if(share)for(const r of items)if(r.stock<=7*r.demand){
    const amount=14*r.demand
    const donor=r.near.find(n=>n.item.stock-amount>21*n.item.demand)?.item
    if(donor){
     donor.stock-=amount
     r.stock+=amount
     transfers++
     events.push({type:'intervention',from_id:donor.id,to_id:r.id,qty:14,medicine:r.name})
    }
   }
   const queue=items.slice()
   for(const r of items)r.need=r.demand*(.85+.3*demand())
   for(let i=0;i<queue.length;i++){
    const r=queue[i], deficit=r.need-r.stock
    r.stock=Math.max(0,-deficit)
    r.need=0
    if(deficit<=0)continue
    const target=r.near.find(n=>n.item.stock>0)
    if(!target)continue
    const spill=deficit*Math.max(.2,1-.015*target.km)
    if(!target.item.need)queue.push(target.item)
    target.item.need+=spill
    events.push({type:'spillover',from_id:r.id,to_id:target.item.id,medicine:r.name,patients:Math.floor(spill)})
   }
   for(const r of items)if(!r.arrival&&r.stock<=r.threshold*r.demand)order(r,day,strain)
  }
  const hospitals=snapshot(state)
  days.push({day,hospitals,events})
  for(const h of hospitals)if(h.stockout){affected.add(h.id);hospitalDaysWithoutStock++}
 }
 return {days,metrics:{affectedHospitals:affected.size,hospitalDaysWithoutStock,transfers}}
}
