import {progress,eta,tint} from './journey'
import {useMemo,useEffect,useRef,useState} from 'react'
import Twin from './Twin'
import Intelligence from './Intelligence'
import Emergency from './Emergency'
import {World} from './Network'
import {statusOf} from '../utils/status'

export default function LiveNetwork({load,revision,staff,track,simulate,draft,read,send}){
  const [twin,enter]=useState(false)
  const [intel,show]=useState(false)
  const [drill,open]=useState(false)
  const [focus,follow]=useState(track)
  const [,tick]=useState(0)
  const [data,setData]=useState()
  const [id,select]=useState(null)
  const [paused,setPaused]=useState(()=>matchMedia('(prefers-reduced-motion: reduce)').matches)
  const [error,failed]=useState(false)
  const [retry,refresh]=useState(0)
  const request=useRef(load)
  request.current=load
  useEffect(()=>{
    let active=true
    request.current().then(next=>{
      if(!active)return
      failed(false)
      const offset=Date.parse(next.server_time)-Date.now()
      next.routes=next.routes.map(([a,b],i)=>{
        const t=next.journeys?.[i]
        return [a,b,false,t?.started?{...t,offset}:null]
      })
      setData(prev=>{
        // Preserve the camera and route meshes when only balances change.
        if(prev&&JSON.stringify(prev.journeys)===JSON.stringify(next.journeys))next.routes=prev.routes
        return next
      })
    }).catch(()=>{if(active)failed(true)})
    return ()=>{active=false}
  },[revision,retry])
  const active=data?.routes.find(r=>r[3]?.id===focus&&focus)
  const routes=useMemo(()=>active?[[...active,true]]:data?.routes,[active,data])
  useEffect(()=>{
    if(!routes?.length)return
    const timer=setInterval(()=>tick(n=>n+1),5000)
    return ()=>clearInterval(timer)
  },[routes])
  const selected=data?.hospitals.find(f=>f.id===id)
  return <section className="surface atlas-panel" aria-label="Live hospital network">
    {error&&<p role="alert">Network update failed. Data may be outdated. <button className="button button-secondary" onClick={()=>refresh(n=>n+1)}>Retry</button></p>}
    {!data&&!error&&<p role="status">Loading hospitals…</p>}
    {data&&(twin?<Twin hospitals={data.hospitals} center={id} staff={staff} read={read}
      paused={paused} setPaused={setPaused} close={()=>enter(false)}/>:intel?<Intelligence hospitals={data.hospitals} staff={staff} read={read} send={send}
      paused={paused} setPaused={setPaused} close={()=>show(false)}/>:drill?<Emergency hospitals={data.hospitals} facility={staff} center={id||staff} simulate={simulate} draft={draft}
      paused={paused} setPaused={setPaused} close={()=>open(false)}/>:<>
      <header className="surface-head">
        <select aria-label="Focus hospital" value={id??''} onChange={e=>select(Number(e.target.value)||null)}>
          <option value="">All {data.hospitals.length} hospitals</option>
          {data.hospitals.map(f=><option key={f.id} value={f.id}>{f.name} · {statusOf(f.status).label}</option>)}
        </select>
        <button className="button button-primary" onClick={()=>show(true)}>Supply intelligence</button>
        <button className="button button-secondary" onClick={()=>open(true)}>Emergency drill</button>
        <button className="button button-secondary" onClick={()=>enter(true)}>Digital twin</button>
        <strong role="status">In transit · {data.routes.length}</strong>
      </header>
      <div className="live-atlas"><World hospitals={data.hospitals} routes={routes} id={id}
        select={select} wide paused={paused} setPaused={setPaused} reset={()=>{select(null);follow(null)}}/></div>
      <div className="atlas-summary">
        <div aria-live="polite">{(selected?[selected]:['safe','warning','critical'].map(status=>({status}))).map(f=>
          <span key={f.status}><i className={'status-dot dot-'+f.status}/>
            {selected?selected.name+' · ':''}{statusOf(f.status).label}
            {selected?selected.criticalItem&&' · '+selected.criticalItem+' · '+selected.daysRemaining+' days':' '+data.hospitals.filter(h=>h.status===f.status).length}
          </span>)}</div>
        {data.routes.length>0&&<ul aria-label="Shipments in transit">{data.routes.map(([from,to,,t],i)=>
          <li key={i}><span>{data.hospitals.find(f=>f.id===from).name} → {data.hospitals.find(f=>f.id===to).name}</span>
            {t&&<Tracking trip={t} focused={active?.[3]===t} toggle={()=>{select(null);follow(active?.[3]===t?null:t.id)}}/>}
          </li>)}</ul>}
        <small>Hospitals with forecast history · {staff?'Your hospital’s dispatches and incoming shipments':'All dispatched shipments'} · Simulated routes, positions and temperatures</small>
      </div>
    </>)}
  </section>
}

function Tracking({trip:t,focused,toggle}){
  const now=Date.now()+t.offset
  const arrival=Date.parse(t.started)+(t.minutes+t.delay)*60000
  const temp=t.warning?10.5:5+1.4*Math.sin(now/10000+t.id)
  return <>
    <button className="button button-secondary" aria-pressed={focused} onClick={toggle}>{focused?'Show all routes':'Track #'+t.id}</button>
    <small>{t.vehicle&&t.vehicle+' · '}{t.route} · {t.km} km · {now>=arrival?'Awaiting receipt since ':'ETA '}{eta(arrival)}
      {t.delay>0&&' · Delayed +'+t.delay+' min'}{t.chilled&&' · '+temp.toFixed(1)+' °C'}{t.warning&&' · Temperature alert'}</small>
    <progress aria-label={'Trip '+t.id} value={progress(t,now)} style={{accentColor:tint(t),width:'100%'}}/>
  </>
}
