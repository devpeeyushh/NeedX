import {useEffect,useState,useRef} from 'react'
import {Signals} from './Signals'
import Planner from './Planner'
import {Status} from './Status'

function Usage({item,days,children}){
  const peak=Math.max(1,...item.history)
  const y=value=>96-90*value/peak
  const points=item.history.map((value,i)=>i*6+','+y(value)).join(' ')
  return <div className="usage">
    <strong>{item.name}</strong>
    <p>Daily usage · 90 days ending {item.through}</p>
    <svg viewBox="0 0 534 100" preserveAspectRatio="none" role="img"
      aria-label={'Daily usage from '+Math.min(...item.history)+' to '+Math.max(...item.history)+' '+item.unit+'. Average '+item.base.daily+'.'}>
      <polygon points={'0,100 '+points+' 534,100'} fill="currentColor" opacity=".09"/>
      <polyline points={points} fill="none" stroke="currentColor" strokeWidth="2" vectorEffect="non-scaling-stroke"/>
      <path d={'M0 '+y(item.base.daily)+' H534'} stroke="var(--ink)" strokeDasharray="5 5"/>
    </svg>
    <p>90-day mean <b>{item.base.daily} {item.unit}</b></p>
    <Signals item={item} days={days}/>
    <details><summary>How the estimate works</summary>
      <p>The dashed line shows the 90-day mean. Projected usage rounds up to whole units. Gaps use available stock and exclude future deliveries. Critical means up to 3 days of cover, at risk up to 7. The map uses a shorter, weighted 7-day average.</p>
      <p>Adaptive demand blends the 90-day mean with the last week. This supply’s fitted recent weight is {Math.round(item.adaptive.weight*100)}%. The hospital score uses the highest supply risk. Less adaptive cover over 30 days raises risk. An alert adds 10 points and a record mismatch sets a minimum of 80. The score expresses priority.</p>
      <p>Weekly error averages the absolute difference between predicted and recorded usage for the last four weeks. Each prediction uses only earlier days. Synthetic history stays fixed when stock changes.</p>
    </details>
    {children}
  </div>
}

export default function Forecast({load,revision,review=false,match,send,purchase}){
  const [adaptive,setAdaptive]=useState(review==='early')
  const [signals,flag]=useState(review==='signals')
  const [days,windowSize]=useState(review==='urgent'?7:14)
  const [gaps,filter]=useState(review==='urgent'||review==='early')
  const [choice,focus]=useState(null)
  const [result,update]=useState(null)
  const [error,failed]=useState(false)
  const [attempt,retry]=useState(0)
  const request=useRef(load)
  request.current=load
  useEffect(()=>{
    let active=true
    request.current(days).then(data=>{
      if(active){update(data);failed(false)}
    }).catch(()=>{if(active)failed(true)})
    return ()=>{active=false}
  },[days,revision,attempt])
  const ready=result?.horizon===days
  const items=ready?result.items.map(base=>({...base,...(adaptive?base.adaptive:{}),base}))
    .sort((a,b)=>(a.cover??Infinity)-(b.cover??Infinity)):[]
  const shortages=items.filter(i=>i.gap>0)
  const flagged=items.filter(i=>i.adaptive.alerts.length)
  const visible=signals?flagged:gaps?shortages:items
  const selected=visible.find(i=>i.id===choice)||visible[0]
  return <section className="surface forecast" aria-label="Supply forecast">
    <header className="surface-head">
      <div><h2>Supply forecast</h2><p role="status">{ready?shortages.length+' of '+items.length+' supplies have a projected gap':error?'':'Loading forecast…'}</p></div>
      <div className="segmented">{[7,14,30].map(n=><button key={n} aria-pressed={days===n} onClick={()=>windowSize(n)}>{n} days</button>)}</div>
    </header>
    {error&&<p className="notice" role="alert">Forecast unavailable. Estimates may be outdated. <button className="button button-secondary" onClick={()=>retry(n=>n+1)}>Retry</button></p>}
    {ready&&result.skipped>0&&<p className="empty">{result.skipped} supplies need 90 consecutive days of history.</p>}
    {items.length>0&&<>
      <div className="risk-line">
        <div role="status">Hospital risk <b>{result.risk}/100</b><meter min="0" max="100" low="40" high="75" optimum="0" value={result.risk} aria-label="Hospital risk"/></div>
        <div className="segmented">{['Baseline','Adaptive'].map((name,i)=><button key={name} aria-pressed={adaptive===!!i} onClick={()=>setAdaptive(!!i)}>{name}</button>)}</div>
        <label className="gap-filter"><input type="checkbox" checked={gaps} onChange={e=>{filter(e.target.checked);flag(false)}}/> Only projected gaps</label>
        <button className="button button-secondary" aria-pressed={signals} disabled={!flagged.length&&!signals} onClick={()=>{flag(!signals);filter(false)}}>{signals?'Show all':'Anomalies'} ({flagged.length})</button>
      </div>
      {selected?<div className="forecast-body">
        <Usage item={selected} days={days}>{match&&<Planner key={[selected.id,days,adaptive,selected.gap].join("-")} item={selected} load={match} send={send} purchase={purchase}/>}</Usage>
        <div className="table-scroll" role="region" aria-label="Projected supply gaps" tabIndex={0}>
          <table><thead><tr><th>Supply</th><th>Available</th><th>Usage</th><th>Gap</th><th>Cover</th></tr></thead>
          <tbody>{visible.map(i=><tr key={i.id}>
            <th scope="row"><button aria-pressed={i.id===selected.id} onClick={()=>focus(i.id)}>{i.name}</button><br/><small>{i.unit}{i.adaptive.alerts.length?' · Check usage or records':''}</small></th>
            <td data-label="Available">{i.available}</td><td data-label="Usage">{i.demand}</td><td data-label="Gap"><strong>{i.gap}</strong></td>
            <td>{i.cover===null?'No usage':<><Status value={i.status}/><br/>{i.cover} days</>}</td>
          </tr>)}</tbody></table>
        </div>
      </div>:<p className="empty">{signals?'No anomalies detected.':'Available stock covers projected usage for '+days+' days.'}</p>}
    </>}
  </section>
}
