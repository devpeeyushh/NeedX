import {useEffect,useState,useRef} from 'react'
import {Maximize,Minimize} from 'lucide-react'

export function Counter({value}){
 const [n,set]=useState(value)
 useEffect(()=>{
  if(matchMedia('(prefers-reduced-motion: reduce)').matches){set(value);return}
  const start=performance.now()
  let id
  function draw(t){
   const u=Math.max(0,Math.min(1,(t-start)/750))
   set(Math.round(value*(1-(1-u)**3)))
   if(u<1)id=requestAnimationFrame(draw)
  }
  draw(start)
  return ()=>cancelAnimationFrame(id)
 },[value])
 return <><span className="spoken">{value.toLocaleString()}</span><span aria-hidden="true">{n.toLocaleString()}</span></>
}

export function Present({target}){
 const [full,set]=useState(false)
 useEffect(()=>{
  function change(){set(!!document.fullscreenElement)}
  function exit(e){if(e.key==='Escape'&&!document.fullscreenElement)set(false)}
  document.addEventListener('fullscreenchange',change)
  document.addEventListener('keydown',exit)
  return ()=>{document.removeEventListener('fullscreenchange',change);document.removeEventListener('keydown',exit)}
 },[])
 useEffect(()=>{target.current?.classList.toggle('presenting',full)},[full])
 async function toggle(){
  if(document.fullscreenElement)return document.exitFullscreen()
  if(full)return set(false)
  try{await target.current.requestFullscreen()}catch{set(true)}
 }
 return <button className="button button-secondary" onClick={toggle}>{full?<Minimize size={16}/>:<Maximize size={16}/>}{full?'Exit presentation':'Present'}</button>
}

export function EventStrip({result,day,jump}){
 const a=result.withoutTransfers.days,b=result.withTransfers.days
 const events=a.map((f,i)=>[f.events.filter(e=>e.type==='spillover').length,b[i].events.filter(e=>e.type==='intervention').length])
 const peak=Math.max(1,...events.flat())
 return <div className="event-strip">
  <div><strong>Day {day}</strong><span>Demand shifts · {events[day][0]}</span><span>Transfers · {events[day][1]}</span></div>
  <div className="event-track">{events.map(([spill,transfer],i)=>{
   const label='Day '+i+', '+spill+' demand shifts without transfers, '+transfer+' transfers with intervention'
   return <button key={i} aria-label={label} title={label} aria-current={day===i?'step':undefined} onClick={()=>jump(i)}>
    {[spill,transfer].map((n,j)=><i key={j} style={{height:n?4+24*Math.sqrt(n/peak):2,opacity:n?1:.22}}/>)}
    <small>{i%5===0?i:''}</small>
   </button>
  })}</div>
 </div>
}

export function Effects(){
 const light=useRef()
 useEffect(()=>{
  const media=matchMedia('(pointer:fine) and (prefers-reduced-motion:no-preference)')
  let active
  function reset(){
   if(active)active.style.removeProperty('translate')
   active=null
   light.current.style.opacity=0
  }
  function move(e){
   if(!media.matches)return reset()
   const button=e.target.closest('.button-primary,.entry')
   if(active!==button)reset()
   active=button
   if(active){
    const r=active.getBoundingClientRect()
    active.style.translate=(e.clientX-r.left-r.width/2)*.045+'px '+(e.clientY-r.top-r.height/2)*.12+'px'
   }
   light.current.style.transform='translate('+(e.clientX-170)+'px,'+(e.clientY-170)+'px)'
   light.current.style.opacity=e.target.closest('.story,.intro,.site-header,.sim-map')?1:0
  }
  document.addEventListener('pointermove',move)
  document.documentElement.addEventListener('pointerleave',reset)
  return ()=>{document.removeEventListener('pointermove',move);document.documentElement.removeEventListener('pointerleave',reset)}
 },[])
 return <div ref={light} className="cursor-light" aria-hidden="true"/>
}
