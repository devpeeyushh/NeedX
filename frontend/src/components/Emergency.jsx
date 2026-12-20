import {useEffect,useMemo,useState} from 'react'
import {World} from './Network'

const secondary='button button-secondary'
const fmt=n=>n.toLocaleString('en-IN')

export default function Emergency({hospitals,center,facility,simulate,close,paused,setPaused,draft}){
  const [config,set]=useState(()=>({
    center:hospitals.some(h=>h.id===center)?center:hospitals[0].id,
    radius:25,factor:8,event:'Flood'
  }))
  const [result,show]=useState()
  const [after,compare]=useState(false)
  const [focus,select]=useState(null)
  const [failed,fail]=useState(false)
  useEffect(()=>{
    let active=true
    fail(false)
    simulate(new URLSearchParams(config)).then(plan=>{
      if(active)show({config,plan})
    }).catch(()=>{if(active)fail(true)})
    return ()=>{active=false}
  },[hospitals,config])
  const plan=result?.config===config&&result.plan
  const name=id=>hospitals.find(h=>h.id===id)?.name
  function field(key,label,items){
    return <label>{label}<select value={config[key]} onChange={e=>{
      set({...config,[key]:key==='event'?e.target.value:+e.target.value})
      compare(false)
      select(null)
    }}>{items.map(([v,text])=><option key={v} value={v}>{text}</option>)}</select></label>
  }
  const scene=useMemo(()=>{
    if(!plan)return
    const nodes=hospitals.map(h=>{
      const a=plan.affected.find(x=>x.id===h.id)
      const gap=a&&(after?a.remaining:a.gap)
      return {...h,criticalItem:null,daysRemaining:null,radius:h.id===config.center?config.radius:null,
        status:gap?'critical':a?'warning':'safe',tint:a?null:'#8da8c0',
        drill:gap?fmt(gap)+' '+plan.unit+' short':a?'In zone · covered':'Outside zone'}
    })
    const paths=after?plan.routes.map(r=>[r.donor,r.recipient,true]):[]
    return {nodes,paths}
  },[plan,hospitals,after,config])
  return <div className="drill">
    <header className="surface-head">
      <div><h2>Emergency response</h2><small>Seven-day simulation · {name(config.center)} · No stock changes</small></div>
      <div className="staff-row">
        <button className={secondary} onClick={()=>set({...config})}>Recalculate</button>
        <button className={secondary} onClick={close}>Return to live network</button>
      </div>
    </header>
    <div className="drill-controls">
      {field('event','Scenario',['Flood','Epidemic','Mass casualty'].map(v=>[v,v]))}
      {field('center','Epicentre',hospitals.map(h=>[h.id,h.name]))}
      {field('radius','Radius',[5,10,25,50,100].map(v=>[v,v+' km']))}
      {field('factor','Demand',[2,4,6,8,10].map(v=>[v,v+'× baseline']))}
    </div>
    {failed?<p role="alert">Couldn’t refresh this scenario. <button className={secondary} onClick={()=>set({...config})}>Retry</button></p>
    :!plan?<p role="status">Estimating demand…</p>:<>
      <div className="drill-stats" role="status">
        {Object.entries({'In zone':plan.affected.length,'Additional demand':fmt(plan.extra),
          'Units short':fmt(plan.remaining+(after?0:plan.allocated)),
          'Gaps closed':after?plan.covered:0,'First arrival':after&&plan.first?plan.first+' min':'—',
          'Surplus used':(after?plan.utilization:0)+'%'}).map(([k,v])=><div key={k}><small>{k}</small><strong>{v}</strong></div>)}
      </div>
      <div className="surface-head">
        <div><strong>{plan.name} · {plan.unit}</strong><br/>
          <small>Red · shortfall / Amber · covered / Blue · outside</small></div>
        <div className="segmented drill-compare">{['Before relief','With relief'].map((text,i)=>
          <button key={text} aria-pressed={after===!!i} onClick={()=>compare(!!i)}>{text}</button>)}</div>
      </div>
      <div className="live-atlas"><World hospitals={scene.nodes} routes={scene.paths} id={focus} select={select}
        wide paused={paused} setPaused={setPaused} reset={()=>select(null)}/></div>
      <div className="atlas-summary">
        {focus&&<div><strong>{name(focus)} · {scene.nodes.find(n=>n.id===focus)?.drill}</strong>
          <button className={secondary} onClick={()=>select(null)}>View region</button></div>}
        <h3>{after?'Proposed routes · '+fmt(plan.allocated)+' units':'Hospitals by unmet demand share'}</h3>
        <small>Based on 90 days of synthetic usage. Open requests and orders count toward coverage. Donors retain a 30-day reserve. Travel times are estimates.</small>
        {after&&!plan.routes.length&&<p>{plan.remaining?'No eligible donor outside the zone.':'No additional transfers needed.'}</p>}
        <ul tabIndex={after&&!plan.routes.length?undefined:0} aria-label={after?'Relief routes':'Affected hospitals'}>
          {after?plan.routes.map(r=><li key={r.donor+'-'+r.recipient}>
            <button className={secondary} onClick={()=>select(r.recipient)}>{name(r.donor)} → {name(r.recipient)}</button>
            <strong>{fmt(r.units)} {plan.unit}</strong> · {r.km} km · {r.minutes} min
            {draft&&r.recipient===facility&&<button className="button button-primary"
              onClick={()=>draft({...r,medicine:plan.medicine})}>Review request</button>}
          </li>):plan.affected.map(a=><li key={a.id}>
            <button className={secondary} onClick={()=>select(a.id)}>{name(a.id)}</button>
            +{fmt(a.extra)} projected · <strong>{fmt(a.gap)} short</strong> · {fmt(a.remaining)} after relief
          </li>)}
        </ul>
      </div>
    </>}
  </div>
}
