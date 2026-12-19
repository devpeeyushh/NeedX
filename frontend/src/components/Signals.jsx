import {useEffect,useState} from 'react'

const labels={weekly_spike:'Weekly usage spike',usage_spike:'High usage in 24 hours',inventory_mismatch:'Stock records disagree'}

export function PrioritySelect({source,hospitals,value,onChange}){
  const [scores,update]=useState(null)
  useEffect(()=>{
    const controller=new AbortController()
    const timer=setTimeout(()=>source('/priorities',{signal:controller.signal})
      .then(update).catch(()=>{if(!controller.signal.aborted)update(false)}),250)
    return ()=>{clearTimeout(timer);controller.abort()}
  },[source,hospitals])
  const ranked=[...hospitals].sort((a,b)=>(scores?.[b.id]??-1)-(scores?.[a.id]??-1))
  return <label>Hospital risk
    <select aria-label="Forecast hospital" value={value??''} onChange={e=>onChange(Number(e.target.value))}>
      <option value="" disabled>Select a hospital</option>
      {ranked.map(h=><option value={h.id} key={h.id}>{h.name}{scores?.[h.id]!=null?' · '+scores[h.id]+'/100':''}</option>)}
    </select>
    {scores===false&&<small>Scores unavailable. Refresh to retry.</small>}
  </label>
}

export function Signals({item,days}){
  const a=item.adaptive
  return <div className="signals">
    <p>Risk {a.risk}/100 · Latest week {a.recent} per day</p>
    {a.alerts.map(key=><p key={key}><b>{labels[key]}</b>{key==='usage_spike'?' · '+a.usage_24h+' units':key==='inventory_mismatch'?' · Check balances and reservations before requesting stock.':''}</p>)}
    <div className="comparison">
      <span>Model</span><span>{days} days</span><span>Weekly error</span>
      <b>Baseline</b><span>{item.base.demand}</span><span>{item.base.weekly_mae}</span>
      <b>Adaptive</b><span>{a.demand}</span><span>{a.weekly_mae}</span>
    </div>
    {item.gap>0?<p>Review a transfer of <b>{item.gap} {item.unit}</b>. Available stock of {item.available} falls short of {item.demand} projected for {days} days. Find donors to account for open requests.</p>:<p>Stock covers this projection. No additional transfer suggested.</p>}
  </div>
}
