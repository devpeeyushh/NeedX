import {useEffect,useMemo,useRef,useState} from 'react'
import {World} from './Network'

const secondary='button button-secondary'
const primary='button button-primary'

export default function Intelligence({hospitals,staff,read,send,paused,setPaused,close}){
  const [query,ask]=useState({q:'',horizon:7})
  const [data,set]=useState()
  const [error,fail]=useState('')
  const [focus,select]=useState(null)
  const [fileError,warn]=useState(false)
  useEffect(()=>{
    let active=true
    set(null)
    fail('')
    read('intelligence?'+new URLSearchParams(query)).then(result=>{
      if(active)set(result)
    }).catch(()=>{if(active)fail('Check the connection and ask about one supply or regional risk over 7, 14 or 30 days.')})
    return ()=>{active=false}
  },[query,hospitals])
  async function download(kind){
    warn(false)
    try{
      const {data,day}=await read('brief/'+kind)
      const link=document.createElement('a')
      link.href='data:'+(kind==='pdf'?'application/pdf':'text/csv')+';base64,'+data
      link.download='NeedX-'+day+'.'+kind
      link.click()
    }catch{warn(true)}
  }
  return <div className="drill intel">
    <header className="surface-head">
      <div><h2>Supply intelligence</h2><small>90-day demand model · Synthetic inventory</small></div>
      <button className={secondary} onClick={close}>Back to network</button>
    </header>
    <form className="surface-head" onSubmit={e=>{
      e.preventDefault()
      ask(Object.fromEntries(new FormData(e.currentTarget)))
      select(null)
    }}>
      <input name="q" aria-label="Supply question" maxLength="150" placeholder="Which hospitals will run out of oxygen in 7 days?"/>
      <select name="horizon" aria-label="Forecast period">{[7,14,30].map(n=><option key={n} value={n}>{n} days</option>)}</select>
      <button className={primary}>Ask</button>
      <button type="reset" className={secondary} onClick={()=>{ask({q:'',horizon:7});select(null)}}>Reset</button>
    </form>
    {error?<p role="alert">{error}</p>:!data?<p role="status">Checking demand…</p>:
      <Analysis {...{data,hospitals,focus,select,paused,setPaused,staff,read,send}}/>}
    <div className="surface-head">
      <div><strong>Daily regional report</strong><br/><small>Today’s snapshot (IST) · All supplies · 7 days</small></div>
      {['pdf','csv'].map(k=><button key={k} className={secondary} onClick={()=>download(k)}>Download {k.toUpperCase()}</button>)}
      {fileError&&<p role="alert">Report unavailable. Try again.</p>}
    </div>
  </div>
}

function Analysis({data,hospitals,focus,select,paused,setPaused,staff,read,send}){
  const {rows,days,score,safe,scope,available,history}=data
  const matches=rows.filter(r=>available?!r.short:r.short)
  const name=id=>hospitals.find(h=>h.id===id)?.name
  const current=rows.find(r=>r.id===focus)||matches.find(r=>r.id===staff)||matches[0]
  const [plan,preview]=useState()
  const routes=useMemo(()=>plan?.legs?.map(l=>[l.donor,plan.site,false,null,plan.legs.length===1])||[],[plan])
  const nodes=useMemo(()=>hospitals.map(h=>{
    const row=rows.find(r=>r.id===h.id)
    return {...h,criticalItem:null,daysRemaining:null,tint:row?null:'#8193aa',
      status:row?.short?row.priority>=50?'critical':'warning':'safe',
      drill:!row?'No forecast':row.short?row.short+' gaps · worst '+row.priority+'%':'Covered'}
  }),[rows,hospitals])
  function choose(id){
    select(id)
    preview(null)
  }
  return <>
    <div className="drill-stats">
      {Object.entries({'Readiness':score==null?'—':score+'%','Assessed':rows.length,'Covered':safe,'At risk':rows.length-safe,
        'Severe':rows.filter(r=>r.priority>=50).length,'Forecast':days+' days'}).map(([k,v])=>
        <div key={k}><small>{k}</small><strong>{v}</strong></div>)}
    </div>
    <div className="surface-head">
      <div role="status"><strong>{scope} · {matches.length} {matches.length===1?'hospital':'hospitals'} {available?'covered':'with projected gaps'}</strong>
        <br/><small>Readiness is the share fully covered by available stock. Red marks a gap of at least 50% of projected demand.</small></div>
      <select aria-label="Inspect hospital" value={focus||''} onChange={e=>choose(+e.target.value||null)}>
        <option value="">Regional view</option>
        {rows.map(r=><option key={r.id} value={r.id}>{name(r.id)} · {r.short} {r.short===1?'gap':'gaps'}</option>)}
      </select>
    </div>
    <div className="live-atlas"><World hospitals={nodes} routes={routes} id={routes.length?null:focus} select={choose}
      wide paused={paused} setPaused={setPaused} reset={()=>choose(null)}/>
      {routes.length>0&&<div className="impact" role="status">
        <strong>Projected gap · {plan.needed} → {plan.remaining}</strong>
        <small>{routes.length} proposed {routes.length===1?'route':'routes'} · After existing commitments</small>
      </div>}
    </div>
    <div className="atlas-summary">
      {current&&<div><h3>{name(current.id)}</h3>
        <strong>{current.short} of {current.total} {current.total===1?'supply':'supplies'} short · Largest gap {current.priority}%</strong></div>}
      {current?.short>0&&!current.picks&&<p>Detailed recommendations are available to this hospital’s staff.</p>}
      {current?.picks?.length>0&&<Recommendation key={String(focus)+'-'+current.id} {...{current,days,read,send,staff,plan,preview}}/>}
      {matches.length>0&&<ul tabIndex={0} aria-label="Matching hospitals">
        {matches.map(r=><li key={r.id}><button className={secondary} onClick={()=>choose(r.id)}>{name(r.id)}</button>
          {r.short?'Largest gap '+r.priority+'%':'Covered'}</li>)}
      </ul>}
      {history&&<details><summary>Decision history · {history.length}</summary>
        {history.length===0&&<p>No recommendations submitted here.</p>}
        {history.map(d=><article key={d.plan} className="staff-line"><div>
          <strong>{d.name} · {new Date(d.created).toLocaleDateString()} · {d.horizon} days</strong>
          <p>Gap {d.gap} · Already requested {d.outstanding} · Projected remainder {d.residual}</p>
          {d.legs.map(l=><p key={l.id}>#{l.id} · {l.units} units · {l.approved?'Approved · ':''}{l.status}</p>)}
        </div></article>)}
      </details>}
    </div>
  </>
}

function Recommendation({current,days,read,send,staff,plan,preview}){
  const [index,pick]=useState(0)
  const active=useRef(true)
  useEffect(()=>{active.current=true;return ()=>{active.current=false}},[])
  const item=current.picks[index]
  const site=current.id
  async function model(strategy){
    preview({busy:true})
    try{
      const params=new URLSearchParams({medicine:item.medicine,units:item.gap,strategy})
      const p=await read((staff?'plan':'plan/'+site)+'?'+params)
      if(active.current)preview({...p,site,strategy,id:crypto.randomUUID()})
    }catch{if(active.current)preview({error:true})}
  }
  return <>
    <div><select aria-label="Recommended supply" value={index} disabled={plan?.busy} onChange={e=>{pick(+e.target.value);preview(null)}}>
      {current.picks.map((p,i)=><option value={i} key={p.medicine}>{p.name} · {p.gap} {p.unit} short</option>)}
    </select>
    {(!staff||send)&&<button className={secondary} disabled={plan?.busy} onClick={()=>model('fewest')}>Preview transfers</button>}
    </div>
    {plan?.busy&&<p role="status">Checking donors…</p>}
    {plan?.error&&<p role="alert">Couldn’t load donors. Retry the preview.</p>}
    {plan?.legs&&<section>
      <h3>What if all requests arrive?</h3>
      <p>{item.gap} short · {item.gap-plan.needed} already requested · {plan.needed-plan.remaining} proposed · {plan.remaining} still needed</p>
      {plan.legs.map(l=><p key={l.donor}>{l.name} · {l.km} km · {l.units} {item.unit}</p>)}
      {plan.remaining>0&&<p>Review purchasing options for the remaining gap.</p>}
      <button className={secondary} onClick={()=>model(plan.strategy==='fewest'?'nearest':'fewest')}>{plan.strategy==='fewest'?'Compare nearest':'Compare fewest donors'}</button>
      {send&&plan.legs.length>0&&<button className={primary} onClick={()=>send({
        medicine:item.medicine,units:item.gap,strategy:plan.strategy,request_id:plan.id,recommendation:days,
        legs:plan.legs.map(({donor,units})=>({donor,units}))
      },()=>preview(null))}>Send for donor approval</button>}
    </section>}
  </>
}
