import {useEffect,useMemo,useRef,useState} from 'react'
import {World} from './Network'

const secondary='button button-secondary'
const modes=['Normal','Emergency','Intervention']
const stamp=at=>new Date(at).toLocaleString()
const fmt=n=>n.toLocaleString('en-IN')

export default function Twin({read,hospitals,center,staff,paused,setPaused,close}){
  const key='needx:twin:1:'+(staff||'reader')
  const [saved,store]=useState(()=>{
    try{return JSON.parse(localStorage.getItem(key))||[]}catch{return []}
  })
  const [result,set]=useState()
  const [busy,wait]=useState(false)
  const [error,fail]=useState('')
  const [day,seek]=useState(0)
  const [mode,choose]=useState(1)
  const [playing,play]=useState(false)
  const [focus,select]=useState(null)
  const seq=useRef(0)

  function restore(data,d=0){
    set(data)
    select(null)
    seek(d)
    play(false)
    fail('')
  }
  async function run(config){
    const id=++seq.current
    wait(true)
    play(false)
    fail('')
    try{
      const data=await read('twin?'+new URLSearchParams(config))
      if(id===seq.current)restore({...data,locations:hospitals.map(({id,name,type,lat,lng})=>({id,name,type,lat,lng}))},2)
    }catch{
      if(id===seq.current)fail('Unable to project this snapshot. Check your connection and select a hospital with 90 days of usage.')
    }finally{if(id===seq.current)wait(false)}
  }
  useEffect(()=>{
    run({center:center||hospitals.find(h=>h.id===67)?.id||hospitals[0].id,medicine:'MED_30',delivery:9000})
    return ()=>{seq.current++}
  },[])
  const horizon=result?.config.horizon
  useEffect(()=>{
    if(!playing)return
    if(day>=horizon){play(false);return}
    const timer=setTimeout(()=>seek(day+1),950)
    return ()=>clearTimeout(timer)
  },[playing,day,horizon])
  function persist(items){
    try{
      localStorage.setItem(key,JSON.stringify(items))
      store(items)
      fail('')
    }catch{fail('Browser storage unavailable. Allow site storage or remove an old replay.')}
  }
  function submit(e){
    e.preventDefault()
    run(Object.fromEntries(new FormData(e.currentTarget)))
  }
  const config=result?.config
  const path=result?.paths[mode]
  const frame=path?.frames[day]
  const scene=useMemo(()=>{
    if(!frame)return
    const nodes=result.locations.map(h=>{
      const short=frame.short.includes(h.id),low=frame.low.includes(h.id),known=result.sites.includes(h.id)
      return {...h,twin:true,status:short?'critical':low?'warning':'safe',tint:known?null:'#879aaa',
        drill:!known?'No forecast':short?'Local shortage':low?'Low reserve':'Covered'}
    })
    return {nodes,routes:frame.routes.map(([a,b])=>[a,b,true])}
  },[frame,result])
  const name=id=>result.locations.find(h=>h.id===id)?.name
  const supply=result?.catalog.find(m=>m.id===config.medicine)
  const baseline=result?.paths[1].frames[day]
  function jump(d){play(false);seek(d)}
  return <div className="drill intel twin">
    <header className="surface-head">
      <div><h2>Hospital digital twin</h2><small>Simulation only · {result?'Snapshot '+stamp(result.at):'Synthetic network'}</small></div>
      <button className={secondary} onClick={close}>Back to network</button>
    </header>
    {error&&<p role="alert">{error}</p>}
    {busy&&<p role="status">Projecting hospital demand…</p>}
    {result&&<>
      <details className="twin-edit" key={result.at}>
        <summary>Adjust scenario · {name(config.center)} · {supply.name}</summary>
        <Controls {...{hospitals,result,config,submit,busy}}/>
      </details>
      <div className="surface-head">
        <div className="segmented drill-compare">{modes.map((label,i)=>
          <button key={label} aria-pressed={mode===i} onClick={()=>choose(i)}>{label}</button>)}</div>
        <small>{mode===0?'Baseline usage and inventory':config.demand+'% demand · '+config.stock+'% opening stock'}
          {mode===2&&' · +'+fmt(config.delivery)+' on day '+config.arrival}</small>
      </div>
      <div className="live-atlas">
        <World hospitals={scene.nodes} routes={scene.routes} id={focus} select={select}
          wide paused={paused} setPaused={setPaused} reset={()=>select(null)}/>
        <div className="impact"><strong>Day {day} of {horizon} · {modes[mode]}</strong>
          <small>{focus?name(focus)+' · '+scene.nodes.find(n=>n.id===focus)?.drill:
            'Shortages '+frame.short.length+' · Low reserves '+frame.low.length}</small></div>
      </div>
      <Timeline result={result} day={day} jump={jump}/>
      <div className="surface-head">
        <button className={secondary} onClick={()=>{if(day===horizon)seek(0);play(!playing)}}>{playing?'Pause timeline':day===horizon?'Replay':'Play timeline'}</button>
        <input type="range" min="0" max={horizon} aria-label="Simulation day" value={day} onChange={e=>jump(+e.target.value)}/>
        <button className={secondary} onClick={()=>{choose(2);jump(config.arrival)}}>Day {config.arrival} · Delivery</button>
      </div>
      <div className="drill-stats">{Object.entries({'Day':day,'Local gaps':frame.short.length,
        'Redirected units':fmt(frame.shifted),'Unmet units':fmt(frame.unmet),
        'Gap days saved':baseline.shortDays-frame.shortDays,
        'Recovery':!path.disrupted?'No gap':path.recovery?'Day '+path.recovery:'Beyond run'}).map(([k,v])=>
        <div key={k}><small>{k}</small><strong>{v}</strong></div>)}</div>
      <div className="atlas-summary">
        <div><select aria-label="Inspect simulation hospital" value={focus||''} onChange={e=>select(+e.target.value||null)}>
          <option value="">Regional view</option>
          {scene.nodes.map(n=><option key={n.id} value={n.id}>{n.name} · {n.drill}</option>)}
        </select>
        <button disabled={saved.some(s=>s.at===result.at)} className={secondary} onClick={()=>persist([result,...saved].slice(0,5))}>Save replay</button></div>
        <small>Red · local shortage / Amber · less than three days left / Green · covered. Routes show demand redirected today.
          Totals run through day {day}. Saved hospital-days compare with the emergency. Recovery is the first sustained return to local coverage at {name(config.center)} over the full run.</small>
        <h3>Projected unmet demand · {supply.unit}</h3>
        <div>{result.paths.map((p,i)=><span key={i}>{modes[i]} <strong>{fmt(p.frames[day].unmet)}</strong></span>)}</div>
        {frame.routes.length>0&&<ul aria-label="Redirected demand" tabIndex={0}>{frame.routes.map(([a,b,n])=>
          <li key={a+'-'+b}><button className={secondary} onClick={()=>select(b)}>{name(a)} → {name(b)}</button> {fmt(n)} {supply.unit}</li>)}</ul>}
      </div>
    </>}
    <div className="atlas-summary">
      <h3>Saved replays</h3><small>Five most recent snapshots in this browser. Saving a sixth replaces the oldest.</small>
      {saved.map(s=><div key={s.at}>
        <button disabled={busy} className={secondary} onClick={()=>{restore(s);choose(2)}}>Load {stamp(s.at)} · {s.config.horizon} days</button>
        <button className={secondary} onClick={()=>persist(saved.filter(x=>x!==s))}>Remove</button>
      </div>)}
    </div>
  </div>
}

function Timeline({result,day,jump}){
  const peak=Math.max(1,...result.paths.flatMap(p=>p.frames.map(f=>f.short.length)))
  return <div className="twin-chart">
    <small>Hospitals short each day · Peak {peak} · Select a day to inspect</small>
    {result.paths.map(({frames},i)=><div key={i}>
      <strong>{modes[i]}</strong>
      <div aria-hidden="true" className="twin-bars">{frames.map((f,d)=>
        <i key={d} className={d===day?'current':''} style={{height:3+20*f.short.length/peak}}
          title={'Day '+d+' · '+f.short.length+' short'} onClick={()=>jump(d)}/>)}</div>
      <b>{frames[day].short.length}</b>
    </div>)}
  </div>
}

function Controls({hospitals,result,config,submit,busy}){
  const [days,set]=useState(config.horizon)
  const [arrival,move]=useState(config.arrival)
  return <form className="drill-controls" onSubmit={submit}>
    <label>Hospital<select name="center" defaultValue={config.center}>{hospitals.map(h=><option key={h.id} value={h.id}>{h.name}</option>)}</select></label>
    <label>Supply<select name="medicine" defaultValue={config.medicine}>{result.catalog.map(m=><option key={m.id} value={m.id}>{m.name}</option>)}</select></label>
    <label>Horizon<select name="horizon" value={days} onChange={e=>{set(+e.target.value);move(Math.min(arrival,+e.target.value))}}>
      {[7,14,30].map(d=><option value={d} key={d}>{d} days</option>)}</select></label>
    <label>Demand (%)<input name="demand" type="number" min={100} max={1000} required defaultValue={config.demand}/></label>
    <label>Opening stock (%)<input name="stock" type="number" min={0} max={300} required defaultValue={config.stock}/></label>
    <label>Delivery units<input name="delivery" type="number" min={0} max={10000000} required defaultValue={config.delivery}/></label>
    <label>Delivery day<input name="arrival" type="number" min={1} max={days} required value={arrival} onChange={e=>move(e.target.value)}/></label>
    <button disabled={busy} className="button button-primary">Run scenario</button>
  </form>
}
