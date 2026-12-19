import {useEffect,useRef,useState} from 'react'
import {World} from './Network'
import {statusOf} from '../utils/status'

export default function LiveNetwork({load,revision,staff}){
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
      setData(prev=>{
        // Preserve the camera and route meshes when only balances change.
        if(JSON.stringify(prev?.routes)===JSON.stringify(next.routes))next.routes=prev.routes
        return next
      })
    }).catch(()=>{if(active)failed(true)})
    return ()=>{active=false}
  },[revision,retry])
  const selected=data?.hospitals.find(f=>f.id===id)
  return <section className="surface atlas-panel" aria-label="Live hospital network">
    {error&&<p role="alert">Network update failed. Data may be outdated. <button className="button button-secondary" onClick={()=>refresh(n=>n+1)}>Retry</button></p>}
    {!data&&!error&&<p role="status">Loading hospitals…</p>}
    {data&&<>
      <header className="surface-head">
        <select aria-label="Focus hospital" value={id??''} onChange={e=>select(Number(e.target.value)||null)}>
          <option value="">All {data.hospitals.length} hospitals</option>
          {data.hospitals.map(f=><option key={f.id} value={f.id}>{f.name} · {statusOf(f.status).label}</option>)}
        </select>
        <strong role="status">In transit · {data.routes.length}</strong>
      </header>
      <div className="live-atlas"><World hospitals={data.hospitals} routes={data.routes} id={id}
        select={select} wide paused={paused} setPaused={setPaused} reset={()=>select(null)}/></div>
      <div className="atlas-summary">
        <div aria-live="polite">{(selected?[selected]:['safe','warning','critical'].map(status=>({status}))).map(f=>
          <span key={f.status}><i className={'status-dot dot-'+f.status}/>
            {selected?selected.name+' · ':''}{statusOf(f.status).label}
            {selected?selected.criticalItem&&' · '+selected.criticalItem+' · '+selected.daysRemaining+' days':' '+data.hospitals.filter(h=>h.status===f.status).length}
          </span>)}</div>
        {data.routes.length>0&&<ul aria-label="Shipments in transit">{data.routes.map(([from,to],i)=>
          <li key={i}>{data.hospitals.find(f=>f.id===from).name} → {data.hospitals.find(f=>f.id===to).name}</li>)}</ul>}
        <small>Hospitals with forecast history · {staff?'Your hospital’s dispatches and incoming shipments':'All dispatched shipments'} · Illustrative routes</small>
      </div>
    </>}
  </section>
}
