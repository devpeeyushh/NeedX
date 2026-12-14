import {useState,useRef,useEffect} from 'react'
import {ArrowLeftRight,Download,Search,Pause,Play,X,ChevronRight,Layers} from 'lucide-react'

export function Gauge({days}){
 return <span className="stock-track" aria-hidden="true"><i key={days} style={{width:Math.min(100,days/30*100)+'%',background:days<=3?'#bd3451':days<=7?'#a65e09':'var(--accent)'}}/></span>
}

function download(list){
 const rows=[['Hospital','Supply','Stock','Unit','Days remaining']]
 for(const h of list)for(const [s,item] of Object.entries(h.fullInventory)){
  rows.push([h.name,s,item.stock,item.unit,item.days])
 }
 const csv=rows.map(row=>row.map(v=>'"'+String(v).replaceAll('"','""')+'"').join(',')).join('\r\n')
 const link=document.createElement('a')
 link.href=URL.createObjectURL(new Blob(['\ufeff',csv],{type:'text/csv;charset=utf-8'}))
 link.download=list.length===2?'NeedX-comparison.csv':'NeedX-inventory.csv'
 link.click()
 setTimeout(()=>URL.revokeObjectURL(link.href),5000)
}

function Compare({hospitals,selectedId}){
 const first=hospitals.find(f=>f.id===selectedId)||hospitals[0]
 const [ids,setIds]=useState([first.id,hospitals.find(f=>f!==first).id])
 const pair=ids.map(id=>hospitals.find(f=>f.id===id))
 const [query,search]=useState('')
 const lowest=s=>Math.min(...pair.map(h=>h.fullInventory[s].days))
 const names=Object.keys(first.fullInventory).filter(s=>s.toLowerCase().includes(query.trim().toLowerCase())).sort((a,b)=>lowest(a)-lowest(b))
 return <>
  <div className="pair">{ids.map((id,i)=><label key={i}>Hospital {i?'B':'A'}
   <select value={id} onChange={e=>setIds(ids.map((n,j)=>i===j?+e.target.value:n))}>
    {hospitals.map(h=><option key={h.id} value={h.id} disabled={h.id===ids[1-i]}>{h.name}</option>)}
   </select>
  </label>)}</div>
  <div className="pair"><input type="search" aria-label="Filter comparison" placeholder="Find a supply" value={query} onChange={e=>search(e.target.value)}/>
  <button className="button button-secondary" onClick={()=>download(pair)}><Download size={16}/>Export both · CSV</button></div>
  <div className="compare-list">
   {!names.length&&<p>No matching supplies.</p>}
   {names.map(s=><section key={s}><h3>{s}</h3><div className="pair">{pair.map((f,i)=>{
    const item=f.fullInventory[s]
    return <div key={f.id}><strong>{i?'B':'A'} · {item.days} days</strong><Gauge days={item.days}/>{item.stock.toLocaleString()} {item.unit}</div>
   })}</div></section>)}
  </div>
 </>
}

function Palette({hospitals,choose,commands}){
 const [query,search]=useState(''),[index,highlight]=useState(0)
 const list=useRef()
 const q=query.trim().toLowerCase()
 const results=[...commands,...hospitals.map(f=>({name:f.name+' · '+f.criticalItem+' · '+f.daysRemaining+' days',run:()=>choose(f.id)}))]
  .filter(r=>r.name.toLowerCase().includes(q))
 useEffect(()=>{list.current.children[index]?.scrollIntoView({block:'nearest'})},[index,query])
 return <>
  <label className="search inventory-search"><Search size={16}/><input aria-label="Find a hospital or command" placeholder="Hospital or command" value={query}
   onChange={e=>{search(e.target.value);highlight(0)}} onKeyDown={e=>{
    if(!results.length)return
    if(e.key==='Enter')results[index]?.run()
    if(['ArrowUp','ArrowDown'].includes(e.key)){
     e.preventDefault()
     highlight((index+(e.key==='ArrowDown'?1:-1)+results.length)%results.length)
    }
   }}/></label>
  <div ref={list} className="command-list">{results.map((r,i)=><button key={r.name} className={i===index?'current':''} onClick={r.run}>{r.name}</button>)}
   {!results.length&&<p>No results found.</p>}
  </div>
 </>
}

export default function Operations({hospitals,selectedId,select,heat,setHeat}){
 const [mode,show]=useState(null),[tick,next]=useState(0)
 const [paused,pause]=useState(()=>matchMedia('(prefers-reduced-motion: reduce)').matches)
 const dialog=useRef(),trigger=useRef()
 const risks=hospitals.filter(f=>f.status!=='safe')
 const current=risks[tick%risks.length]
 useEffect(()=>{
  if(paused||risks.length<2)return
  const timer=setInterval(()=>next(n=>n+1),6500)
  return ()=>clearInterval(timer)
 },[paused,risks.length])
 useEffect(()=>{
  function shortcut(e){
   if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='k'&&!document.querySelector('dialog[open]')){
    e.preventDefault()
    show('search')
   }
  }
  window.addEventListener('keydown',shortcut)
  return ()=>window.removeEventListener('keydown',shortcut)
 },[])
 useEffect(()=>{
  if(!mode)return
  dialog.current.showModal()
  dialog.current.querySelector('input')?.focus()
 },[mode])
 function close(){dialog.current.close()}
 const commands=[
  {name:'Compare hospitals',run:()=>show('compare')},
  {name:heat?'Hide shortage heatmap':'Show shortage heatmap',run:()=>{close();setHeat(!heat)}},
  {name:'Export inventory CSV',run:()=>{close();download(hospitals)}}
 ]
 return <div className="operations">
  <div className="ticker">
   {current?<><button aria-label={paused?'Play inventory ticker':'Pause inventory ticker'} onClick={()=>pause(!paused)}>{paused?<Play size={15}/>:<Pause size={15}/>}</button>
    <button className="feed" onClick={e=>select(current.id,e.currentTarget)}><span key={current.id}>{current.name} · {current.criticalItem} · {current.daysRemaining} days left</span></button>
    <button aria-label="Next reserve" onClick={()=>next(n=>n+1)}><ChevronRight size={17}/></button></>:'No shortage alerts'}
  </div>
  <div className="ops-actions">
   <button aria-keyshortcuts="Control+k Meta+k" ref={trigger} onClick={()=>show('search')}><Search size={16}/>Search <kbd aria-hidden="true">Ctrl K</kbd></button>
   <button aria-pressed={heat} onClick={commands[1].run}><Layers size={16}/>Heatmap</button>
   <button onClick={commands[0].run}><ArrowLeftRight size={16}/>Compare</button>
   <button onClick={commands[2].run}><Download size={16}/>Export CSV</button>
  </div>
  <dialog ref={dialog} className="inventory-dialog ops-dialog" aria-labelledby="ops-title" onClose={()=>show(null)}>
   <header className="surface-head"><div><h2 id="ops-title">{mode==='search'?'Quick search':'Compare hospitals'}</h2>
    <p>{mode==='search'?'Use ↑ ↓ to navigate and Enter to choose.':'Bars show days of cover up to 30 days.'}</p></div>
    <button className="icon-button" aria-label="Close dialog" onClick={close}><X size={18}/></button>
   </header>
   {mode==='search'&&<Palette hospitals={hospitals} commands={commands} choose={id=>{close();select(id,trigger.current)}}/>}
   {mode==='compare'&&<Compare hospitals={hospitals} selectedId={selectedId}/>}
  </dialog>
 </div>
}
