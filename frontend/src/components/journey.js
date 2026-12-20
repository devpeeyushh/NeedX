export function progress(t,now=Date.now()+t.offset){
  const moving=Math.max(now,Date.parse(t.stopped)||0)-Date.parse(t.started)-t.delay*60000
  return Math.min(1,Math.max(0,moving/(60000*t.minutes)))
}
export const bend=t=>t.route==='Bypass'?-.28:.12
export const tint=t=>t.warning?'#ff637f':t.delay?'#ffbd57':'#4ce4ed'
export const eta=time=>new Date(time).toLocaleString('en-IN',{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'})
