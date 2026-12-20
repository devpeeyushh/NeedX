import {useState,useEffect,useRef,useMemo,useLayoutEffect,Fragment} from 'react'
import {ArrowRight,ArrowDown,Plus,Minus,Rotate3D,LocateFixed,Pause,Play,X,Sun,Moon,ChevronRight,ChevronLeft,Scan} from 'lucide-react'
import {useNetwork,fetchRecommendation} from '../api/hospitals'
import {compareSimulation} from '../api/simulate'
import {apiFetch} from '../api/client'
import CommandMap from './CommandMap'
import {SCENARIOS} from '../data/scenarios'

const chapters=['Network','Shortage','Cascade','Intervention','Outcome']
export function World({hospitals,id,select,routes,wide,paused,setPaused,reset}){
 const [day,setDay]=useState(false)
 const host=useRef(),engine=useRef(),state=useRef()
 const [pointer,hover]=useState(null),[fallback,fail]=useState(false)
 const current=pointer&&hospitals.find(f=>f.id===pointer.f.id)
 const tip=current&&{...pointer,f:current}
 state.current={day,hospitals,id,select,routes,wide,paused,fail:()=>fail(true)}
 useEffect(()=>{
  if(!hospitals.length||fallback)return
  let active=true
  import('./Terrain').then(({mount})=>{if(active)engine.current=mount(host.current,hospitals,state,hover)}).catch(()=>fail(true))
  return ()=>{active=false;engine.current?.destroy();engine.current=null}
 },[hospitals.length,fallback])
 return <div className={day?"world daylight":"world"}>
  {fallback?<CommandMap hospitals={hospitals} selectedId={id} onSelect={select} events={routes.map(([from_id,to_id,s,trip])=>({from_id,to_id,trip,type:s?'spillover':'intervention'}))}/>:<div className="terrain" ref={host} aria-hidden="true"/>}
  {tip&&<div className="tip" style={{left:tip.x,top:tip.y}}><strong>{tip.f.name}</strong><br/>{tip.f.drill||(tip.f.status==='safe'?'Stable':tip.f.status==='warning'?'At risk':'Critical')} · {tip.f.type}{tip.f.criticalItem&&<><br/>{tip.f.criticalItem} · {tip.f.daysRemaining} days</>}</div>}
  {!fallback&&<div className="tools">{[[day?Moon:Sun,day?'Night mode':'Day mode','day'],[Plus,'Zoom in',1.3],[Minus,'Zoom out',1/1.3],[Rotate3D,'Rotate view','rotate'],[LocateFixed,'Reset camera','reset'],[paused?Play:Pause,paused?'Resume motion':'Pause motion','pause']].map(([Icon,name,key])=><button key={name} aria-label={name} title={name} onClick={()=>{
   if(key==='day')return setDay(!day)
   if(key==='pause')return setPaused(!paused)
   if(key==='reset')reset()
   engine.current?.control(key)
  }}><Icon size={18}/></button>)}</div>}
 </div>
}
export default function Network(){
 const {hospitals,loading,error,refresh}=useNetwork()
 const [step,go]=useState(0), [chosen,select]=useState(null), [paused,setPaused]=useState(()=>matchMedia("(prefers-reduced-motion: reduce)").matches)
 const [run,finish]=useState(),[plans,save]=useState({}),[alerts,count]=useState(null),[failure,warn]=useState(false)
 const story=useRef()
 const risk=useMemo(()=>hospitals.filter(f=>f.status!=='safe').sort((a,b)=>a.daysRemaining-b.daysRemaining),[hospitals])
 const critical=risk.filter(f=>f.status==='critical')
 const stop=critical.findIndex(f=>f.id===chosen)
 const visit=delta=>select(critical[(stop+delta+critical.length)%critical.length].id)
 useEffect(()=>{
  if(!hospitals.length)return
  let active=true
  Promise.all([compareSimulation('oxygen',42),apiFetch('/alerts'),Promise.all(risk.map(async f=>[f.id,(await fetchRecommendation(f.id)).best_interventions]))]).then(([result,list,options])=>{
   if(active){finish(result);count(list.length);save(Object.fromEntries(options))}
  }).catch(()=>{if(active)warn(true)})
  return ()=>{active=false}
 },[hospitals,risk])
 useEffect(()=>{
  function track(){
   const rect=story.current.getBoundingClientRect(), travel=rect.height-story.current.firstElementChild.offsetHeight
   go(Math.max(0,Math.min(4,Math.round(-rect.top*4/Math.max(1,travel)))))
  }
  track();window.addEventListener('scroll',track);window.addEventListener('resize',track)
  return ()=>{window.removeEventListener('scroll',track);window.removeEventListener('resize',track)}
 },[])
 useEffect(()=>select(null),[step])
 const jump=i=>{
  const node=story.current
  select(null)
  window.scrollTo({top:scrollY+node.getBoundingClientRect().top+(node.offsetHeight-node.firstElementChild.offsetHeight)*i/4,behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'})
 }
 const base=run?.withoutTransfers, assisted=run?.withTransfers
 const spill=base?.days[1].events.find(e=>e.type==='spillover')
 const source=spill?.from_id??2
 const transfer=assisted?.days[1].events.find(e=>e.to_id===source&&e.type==='intervention')
 const name=id=>hospitals.find(f=>f.id===id)?.name
 const focus=chosen||([1,2,3].includes(step)?source:null)
 const item=hospitals.find(h=>h.id===chosen)
 const routes=useMemo(()=>{
  if(!chosen&&step===2&&spill)return [[source,spill.to_id,true]]
  if(!chosen&&step===3&&transfer)return [[transfer.from_id,source,false]]
  if(!chosen&&step!==0)return []
  return (chosen?[chosen]:Object.keys(plans).map(Number)).flatMap(id=>(plans[id]||[]).slice(0,chosen?3:1).map(f=>[f.donor_id,id,false]))
 },[chosen,step,plans,spill,transfer,source])
 const day=(mode,d)=>mode?.days[d].hospitals.find(f=>f.id===source)?.daysRemaining
 const titles=['Predict shortages.','Oxygen runs low.','Demand moves.','Stock arrives.','Thirty days later.']
 const texts=['Trace how a shortage spreads across coastal Karnataka and see where hospitals can share supplies.',
 name(source)+' starts the oxygen scenario with '+day(base,0)+' day of supply. Follow the first day under two different policies.',
 spill?name(source)+' runs out on day one. Unmet demand shifts to '+name(spill.to_id)+', shown in amber.':'No spillover was recorded on day one.',
 transfer?name(transfer.from_id)+' sends a 14-day supply to '+name(source)+'. It ends day one with '+day(assisted,1)+' days of cover instead of '+day(base,1)+'.':'No transfer was recorded for this hospital on day one.',
 'Hospital-days without oxygen across the network, using the same demand in both runs.']
 const scene=useMemo(()=>!chosen&&base&&step? (step===3?assisted:base).days[step===1?0:step===4?30:1].hospitals:hospitals,[base,assisted,step,chosen,hospitals])
 return <>
 <div ref={story} className="story"><section className="stage">
  <div className="atlas">
   <World hospitals={scene} routes={routes} id={focus} select={select} wide={stop<0&&(step>1||!!chosen)} paused={paused} setPaused={setPaused} reset={()=>{select(null);if(step)jump(0)}}/>
   {!!critical.length&&<div className="tour">
    {stop<0?<button onClick={()=>visit(1)}><Scan size={16}/> Critical tour</button>:<>
     <button aria-label="Previous critical hospital" onClick={()=>visit(-1)}><ChevronLeft size={17}/></button>
     <span>Critical {stop+1}/{critical.length}</span>
     <button aria-label="Next critical hospital" onClick={()=>visit(1)}><ChevronRight size={17}/></button>
    </>}
   </div>}
   <div className="geo">Coastal Karnataka, IN <span>13°15′ N　74°51′ E</span></div>
   <div className="atlas-foot"><select aria-label="Inspect a hospital" value={chosen||''} onChange={e=>select(+e.target.value||null)}>
    <option value="">Inspect a hospital</option>{[...hospitals].sort((a,b)=>a.name.localeCompare(b.name)).map(f=><option key={f.id} value={f.id}>{f.name}</option>)}
   </select><span>{chosen||!step?routes.length?'Suggested supply routes':'No suggested routes':step===4?'Day 30 · No transfers':step===1?'Starting oxygen stock':step===2?'Ambulance · simulated demand shift':'Simulated supply transfer'}</span></div>
  </div>
  <div className="narrative" key={item?.id||step} aria-live="polite">
  {item?<><button className="dismiss" onClick={()=>select(null)}><X size={16}/> Close details</button><h1>{item.name}</h1><p>{item.criticalItem} · {item.daysRemaining} days left</p>
   {plans[chosen]?.map(d=><div className="donor" key={d.donor_id}>{d.donor_name} · {d.distance_km} km</div>)}
   <a className="button button-primary" href={'/dashboard?facility='+chosen}>View inventory <ArrowRight size={17}/></a></>:
  <><div className="chapter">{step?'Oxygen shortage / Seed 42':'Hospital supply simulation'}</div>
  <h1>{titles[step]}{!step&&<><br/><span>Prevent cascades.</span></>}</h1>
  {step===0?<Description text={texts[0]}/>:<p>{!run?'Preparing comparison…':texts[step]}</p>}
  {step===4&&run&&<div className="outcomes">{[base,assisted].map((m,i)=><div key={i}><strong>{m.metrics.hospitalDaysWithoutStock}</strong>{i?'With transfers':'Without transfers'}</div>)}</div>}
  <div className="actions">{step<4&&<button className="button button-primary" onClick={()=>step?jump(step+1):select(risk[0]?.id||hospitals[0]?.id)}>{step?chapters[step+1]:'Explore network'} <ArrowRight size={17}/></button>}
  <a href="/simulator" className={step===4?'button button-primary':'text-link'}>Run simulation</a></div></>}
  {loading&&<p role="status">Loading network…</p>}
  {(error||failure)&&<button className="dismiss" onClick={()=>{warn(false);refresh()}}>Network unavailable. Retry</button>}
  </div>
  <div className="readout">{['safe','warning','critical'].map((s,i)=><span key={s} className={'cover-'+s}>{['Stable','At risk','Critical'][i]} <b>{scene.filter(h=>h.status===s).length}</b></span>)}<span>{step&&!chosen?'Oxygen only':'Supply alerts'} <b>{step&&!chosen?'':alerts??'–'}</b></span></div>
  <nav className="chapters" aria-label="Network story">{chapters.map((c,i)=><button key={c} aria-label={'0'+(i+1)+' '+c} aria-current={i===step?'step':undefined} onClick={()=>jump(i)}><span>0{i+1}</span> {i===step&&c}</button>)}<a href="#scenarios" onClick={e=>{e.preventDefault();document.getElementById('scenarios').scrollIntoView()}}>Skip story <ArrowDown size={14}/></a></nav>
 </section></div>
 <section className="wrap editorial" id="scenarios"><div className="editorial-intro"><h2>Choose a disruption</h2><p>{hospitals.length} hospitals, {Object.keys(hospitals[0]?.fullInventory||{}).length} supplies and {hospitals.reduce((sum,f)=>sum+Object.keys(f.fullInventory).length,0).toLocaleString('en-US')} inventory records. Compare two 30-day runs.</p><a className="text-link" href="/?replay=1">Replay introduction</a></div>
 <div className="scenario-cards">{Object.entries(SCENARIOS).map(([id,s])=><a className="scenario-card" key={id} href={'/simulator?scenario='+id}><s.Icon/><div><h3>{s.name}</h3><p>{s.description}</p></div><ArrowRight/></a>)}</div></section>
 </>
}




// Read actual wrapped positions so columns follow the font and the available width.
// Updating delays preserves the running animation timeline on resize.
function Description({text}){
 const ref=useRef()
 useLayoutEffect(()=>{
  const node=ref.current
  const align=()=>{
   const words=Array.from(node.querySelectorAll('i'))
   const bounds=node.getBoundingClientRect()
   const positions=words.map(word=>word.getBoundingClientRect())
   const rows=[...new Set(positions.map(p=>Math.round(p.top)))]
   words.forEach((word,i)=>{
    const rect=positions[i]
    const column=Math.round(8*(rect.left-bounds.left)/Math.max(1,bounds.width))
    const row=rows.indexOf(Math.round(rect.top))
    word.style.setProperty('--delay',(column*94+row*76)+'ms')
   })
  }
  align()
  const observer=new ResizeObserver(align)
  observer.observe(node)
  return ()=>observer.disconnect()
 },[])
 return <p className="description" ref={ref}><span className="spoken">{text}</span>
  <span aria-hidden="true">{text.split(' ').map((word,i)=><Fragment key={i}><i><span>{word}</span></i>{' '}</Fragment>)}</span>
 </p>
}

