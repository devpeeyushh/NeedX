import {useEffect,useState} from 'react'
import Scanner from './Scanner'
import {eta} from './journey'

const primary='button button-primary',secondary='button button-secondary'
const details=t=>t.route+' · '+t.km+' km · '+t.minutes+' min · ₹'+t.cost

function Fleet({fleet,submit,admin}){
  const [kind,set]=useState('vehicle')
  return <section className="surface staff-form">
    <h2>Fleet availability</h2>
    {admin&&<form onSubmit={e=>{
      e.preventDefault()
      const f=e.currentTarget
      submit('fleet',{kind,label:f.entry.value,chilled:!!f.cool?.checked},()=>f.reset())
    }}>
      <label>Resource<select value={kind} onChange={e=>set(e.target.value)}>
        <option value="vehicle">Vehicle</option><option value="driver">Driver</option>
      </select></label>
      <label>Fleet label<input name="entry" required maxLength="60" placeholder="Use a demo ID"/></label>
      {kind==='vehicle'&&<label className="staff-check"><input type="checkbox" name="cool"/>Refrigerated vehicle</label>}
      <button className={secondary}>Add {kind}</button>
    </form>}
    {!fleet.length&&<p>Ask a hospital administrator to register vehicles and drivers.</p>}
    {fleet.map(r=><div className="staff-row" key={r.id}>
      <div><strong>{r.label}</strong><p>{r.kind}{r.chilled?' · refrigerated':''} · {r.busy?'In transit':r.active?'Available':'Off duty'}</p></div>
      {admin&&!r.busy&&<button className={secondary} onClick={()=>submit('fleet/'+r.id+(r.active?'/disable':'/enable'),{})}>{r.active?'Disable':'Enable'}</button>}
    </div>)}
  </section>
}

function Dispatch({t,fleet,load,submit}){
  const [chilled,cold]=useState(false),[urgent,rush]=useState(false)
  const [routes,set]=useState()
  useEffect(()=>{
    let active=true
    load('journeys/'+t.id+'/options?chilled='+chilled).then(r=>{if(active)set(r)}).catch(()=>{if(active)set([])})
    return ()=>{active=false}
  },[chilled,t.id])
  const options=routes?.slice().sort((a,b)=>(urgent?a.minutes-b.minutes:0)||a.cost-b.cost)
  return <form className="surface staff-form" onSubmit={e=>{
    e.preventDefault()
    const f=e.currentTarget
    submit('transfers/'+t.id+'/dispatch',{vehicle:+f.vehicle.value,driver:+f.driver.value,urgent,chilled})
  }}>
    <h2>Fleet dispatch · #{t.id}</h2>
    <p>{t.receiver} · {t.name} × {t.units}</p>
    <label className="staff-check"><input type="checkbox" checked={chilled} onChange={()=>{cold(!chilled);set(null)}}/>Cold chain</label>
    <label className="staff-check"><input type="checkbox" checked={urgent} onChange={()=>rush(!urgent)}/>Urgent · fastest route</label>
    {['vehicle','driver'].map(k=><label key={k}>Available {k}
      <select name={k} required key={k==='vehicle'&&chilled}>
        <option value="">Choose {k}</option>
        {fleet.filter(r=>r.kind===k&&r.active&&!r.busy&&(k==='driver'||!chilled||r.chilled)).map(r=>
          <option key={r.id} value={r.id}>{r.label}</option>)}
      </select></label>)}
    {options?.length===0&&<p role="alert">Route unavailable. Refresh transfers.</p>}
    {options?.map((r,i)=><div key={r.route}>{i? 'Alternative':<strong>{urgent?'Fastest':'Lowest cost'}</strong>}<p>{details(r)}</p></div>)}
    <button className={primary} disabled={!options?.length}>Dispatch with QR</button>
  </form>
}

function Trip({t,user,submit,track,transfers}){
  const item=transfers.find(r=>r.id===t.transfer)
  const [label,set]=useState(),[code,read]=useState('')
  const id=t.transfer,path='journeys/'+id+'/',sender=user.facility_id===t.donor
  const simulate=(action,text)=><button className={secondary} onClick={()=>{
    if(action!=='review'||confirm('Acknowledge the simulated temperature alert and release the receipt hold?'))submit(path+'simulate/'+action,{})
  }}>{text}</button>
  return <article className="staff-line">
    <div><small>#{id} · {t.urgent?'Urgent':'Standard'} · {t.vehicle||'Quick dispatch'} {t.driver}</small>
      <h3>{t.sender} → {t.receiver}</h3>
      {item&&<p>{item.name} · {item.units} {item.unit}</p>}
      <p>{details(t)}{t.chilled?' · Refrigerated':''}</p>
      <p>{t.finished?'Delivered '+eta(t.finished):'ETA '+eta(t.eta)}
        {t.delay>0?' · Delayed +'+t.delay+' min':t.late||!t.finished&&Date.parse(t.eta)<Date.now()?' · Late':''}
        {t.warning?' · Temperature alert · Receipt blocked':t.excursion?' · Alert reviewed':''}</p>
    </div>
    {!t.finished&&<>
      <div className="staff-row">
        <button className={secondary} onClick={()=>track(id)}>Track on map</button>
        {user.role!=='viewer'&&(sender?<>{simulate('delay','Simulate delay')}
          {t.chilled&&!t.warning&&simulate('excursion','Simulate excursion')}
          {t.managed&&<button className={primary} onClick={()=>{
            if(confirm('Issue a 24-hour QR label? Any previous code for this delivery will stop working.'))submit(path+'label',{},set)
          }}>{label?'Replace QR':'Issue QR'}</button>}
        </>:t.warning&&user.role==='admin'&&simulate('review','Review alert'))}
      </div>
      {label&&<div><p>Valid for 24 hours. A new label replaces this one.</p>
        <img src={label.image} alt="Delivery QR" style={{maxWidth:'100%'}}/><p><code>{label.code}</code></p>
        <button className={secondary} onClick={()=>set(null)}>Hide label</button></div>}
      {!sender&&user.role!=='viewer'&&(t.warning?<p>Receiving administrator review required.</p>:t.managed?
        <div className="staff-form"><Scanner delivery apply={v=>{const ok=v.startsWith('NX-'+id+'-');read(ok?v:'');return ok}}/>
          {code&&<button className={primary} onClick={()=>submit('transfers/'+id+'/receive',{code})}>Confirm delivery</button>}</div>
        :<p>Receive quick dispatches in Transfers.</p>)}
    </>}
  </article>
}

export default function Logistics(props){
  const {user,transfers,load,trip}=props
  const [data,set]=useState(),[error,fail]=useState(false)
  useEffect(()=>{
    let active=true
    Promise.all([load('fleet'),load('logistics')]).then(([fleet,report])=>{
      if(active){set({...report,fleet});fail(false)}
    }).catch(()=>{if(active)fail(true)})
    return ()=>{active=false}
  },[transfers])
  if(error)return <p role="alert">Logistics unavailable. Refresh to retry.</p>
  if(!data)return <p role="status">Loading fleet…</p>
  const {stats:s,trips,fleet}=data
  const first=(a,b)=>Number(b===trip)-Number(a===trip)
  return <div className="supply" style={{overflowWrap:'anywhere'}}>
    <div className="supply-metrics">{Object.entries({'In transit':s.active,Delivered:s.delivered,Delayed:s.delayed,'Temperature alerts':s.excursions,
      'Mean delivery':s.average==null?'—':s.average+' min','Outbound cost':'₹'+s.outbound_cost}).map(([key,value])=>
      <div key={key}><small>{key}</small><b>{value}</b></div>)}</div>
    <div className="staff-grid">
      <div><Fleet {...props} fleet={fleet} admin={user.role==='admin'}/></div>
      <div><section className="surface">
        <header className="surface-head"><div><h2>Delivery log</h2><p>Simulated routes, costs and temperatures · Delays add 15 minutes.</p></div></header>
        {!trips.length&&<p className="empty">Dispatch an approved transfer to track it here.</p>}
        {trips.filter(t=>!t.finished).sort((a,b)=>first(a.transfer,b.transfer)).map(t=><Trip key={t.transfer} {...props} t={t}/>)}
      </section>
      {transfers.filter(t=>t.actions.includes('dispatch')).sort((a,b)=>first(a.id,b.id)).map(t=><Dispatch key={t.id} {...props} fleet={fleet} t={t}/>)}
      {!!s.delivered&&<details className="surface"><summary className="surface-head">Completed deliveries · {s.delivered}</summary>
        {trips.filter(t=>t.finished).map(t=><Trip key={t.transfer} {...props} t={t}/>)}</details>}
      </div>
    </div>
  </div>
}
