import {useEffect,useState,useRef} from 'react'
import Planner from './Planner'
import {Status} from './Status'

function Usage({item,children}){
  const peak=Math.max(1,...item.history)
  const y=value=>96-90*value/peak
  const points=item.history.map((value,i)=>i*6+','+y(value)).join(' ')
  return <div className="usage">
    <strong>{item.name}</strong>
    <p>Daily usage · 90 days ending {item.through}</p>
    <svg viewBox="0 0 534 100" preserveAspectRatio="none" role="img"
      aria-label={'Daily usage from '+Math.min(...item.history)+' to '+Math.max(...item.history)+' '+item.unit+'. Average '+item.daily+'.'}>
      <polygon points={'0,100 '+points+' 534,100'} fill="currentColor" opacity=".09"/>
      <polyline points={points} fill="none" stroke="currentColor" strokeWidth="2" vectorEffect="non-scaling-stroke"/>
      <path d={'M0 '+y(item.daily)+' H534'} stroke="var(--ink)" strokeDasharray="5 5"/>
    </svg>
    <p>Daily mean <b>{item.daily} {item.unit}</b> · Average weekly error <b>{item.weekly_mae} {item.unit}</b></p>
    <details><summary>How the estimate works</summary>
      <p>The dashed line shows the 90-day mean. Projected usage rounds up to whole units. Gaps use available stock and exclude future deliveries. Critical means up to 3 days of cover, at risk up to 7. The map uses a shorter, weighted 7-day average.</p>
      <p>Weekly error averages the absolute difference between predicted and recorded usage for the last four weeks. Each prediction uses only earlier days. Synthetic history stays fixed when stock changes.</p>
    </details>
    {children}
  </div>
}

export default function Forecast({load,revision,review=false,match,send}){
  const [days,windowSize]=useState(review?7:14)
  const [gaps,filter]=useState(review)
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
  const items=ready?result.items:[]
  const shortages=items.filter(i=>i.gap>0)
  const visible=gaps?shortages:items
  const selected=visible.find(i=>i.id===choice)||visible[0]
  return <section className="surface forecast" aria-label="Supply forecast">
    <header className="surface-head">
      <div><h2>Supply forecast</h2><p role="status">{ready?shortages.length+' of '+items.length+' supplies have a projected gap':error?'':'Loading forecast…'}</p></div>
      <div className="segmented">{[7,14,30].map(n=><button key={n} aria-pressed={days===n} onClick={()=>windowSize(n)}>{n} days</button>)}</div>
    </header>
    {error&&<p className="notice" role="alert">Forecast unavailable. Estimates may be outdated. <button className="button button-secondary" onClick={()=>retry(n=>n+1)}>Retry</button></p>}
    {ready&&result.skipped>0&&<p className="empty">{result.skipped} supplies need 90 consecutive days of history.</p>}
    {items.length>0&&<>
      <label className="gap-filter"><input type="checkbox" checked={gaps} onChange={e=>filter(e.target.checked)}/> Only projected gaps</label>
      {selected?<div className="forecast-body">
        <Usage item={selected}>{match&&<Planner key={[selected.id,days,selected.gap].join("-")} item={selected} load={match} send={send}/>}</Usage>
        <div className="table-scroll" role="region" aria-label="Projected supply gaps" tabIndex={0}>
          <table><thead><tr><th>Supply</th><th>Available</th><th>Usage</th><th>Gap</th><th>Cover</th></tr></thead>
          <tbody>{visible.map(i=><tr key={i.id}>
            <th scope="row"><button aria-pressed={i.id===selected.id} onClick={()=>focus(i.id)}>{i.name}</button><br/><small>{i.unit}</small></th>
            <td data-label="Available">{i.available}</td><td data-label="Usage">{i.demand}</td><td data-label="Gap"><strong>{i.gap}</strong></td>
            <td>{i.cover===null?'No usage':<><Status value={i.status}/><br/>{i.cover} days</>}</td>
          </tr>)}</tbody></table>
        </div>
      </div>:<p className="empty">Available stock covers projected usage for {days} days.</p>}
    </>}
  </section>
}
