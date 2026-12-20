import {progress,bend,tint} from './journey'
import {useId,useState,useRef,useLayoutEffect} from 'react'
import {Plus,Minus,LocateFixed} from 'lucide-react'
import land from '../data/coastal-karnataka.json'
import {statusOf} from '../utils/status'

const cities=[['Kundapura',13.64,74.64],['Udupi',13.34,74.69],['Karkala',13.2,75.06],['Mangaluru',12.85,74.78]]
const colors={safe:'#82dfbc',warning:'#ffca77',critical:'#ff829f'}
export default function CommandMap({hospitals,selectedId,activeDonorId,onSelect,events=[],policy,frame,heat=false,preview=false}){
 const meshId=useId()
 const root=useRef(),drag=useRef()
 const [[w,h],size]=useState([600,400])
 const [[zoom,dx,dy],view]=useState([1,0,0])
 useLayoutEffect(()=>{
  const ro=new ResizeObserver(([{contentRect:r}])=>size([r.width,r.height]))
  ro.observe(root.current)
  return ()=>ro.disconnect()
 },[])
 const unit=Math.min(h/1.04,w/.66)*zoom
 const x=lon=>w/2+dx+(lon-74.86)*unit*.974
 const y=lat=>h/2+dy+(13.25-lat)*unit
 const nodes=new Map(hospitals.map(f=>[f.id,f]))
 const routes=events.filter(e=>e.from_id&&e.to_id)
 if(activeDonorId)routes.push({from_id:activeDonorId,to_id:selectedId})
 function scale(z){
  z=Math.min(12,Math.max(1,z))
  view(z===1?[1,0,0]:[z,dx*z/zoom,dy*z/zoom])
 }
 const priority=f=>f.id===selectedId||f.id===activeDonorId?4:f.status==='critical'?3:f.status==='warning'?2:1
 return <div className="map-frame" ref={root} role={preview?'img':'region'} aria-label={preview?'Hospital supply map of coastal Karnataka':(policy?policy+'. ':'')+'Regional supply map. Select hospitals using the list or selector.'}>
 <svg width="100%" height="100%" aria-hidden="true" style={{display:'block',touchAction:zoom>1?'none':'pan-y',cursor:zoom>1?'grab':'default'}}
 onPointerDown={e=>{drag.current=[e.clientX,e.clientY,dx,dy];if(zoom>1)e.target.setPointerCapture(e.pointerId)}}
 onPointerMove={e=>{
  if(!drag.current||!e.buttons||zoom<=1)return
  const [a,b,c,d]=drag.current
  const clamp=(n,max)=>Math.max(-max,Math.min(max,n))
  view([zoom,clamp(c+e.clientX-a,unit*.32),clamp(d+e.clientY-b,unit*.47)])
 }} onPointerCancel={()=>drag.current=null}>
 <defs><pattern id={meshId} width={unit*.2} height={unit*.2} patternUnits="userSpaceOnUse" x={x(74.8)} y={y(13.2)}><path d={`M0 ${unit*.2}V0H${unit*.2}`} stroke="#9fbeda" strokeOpacity=".28" fill="none"/></pattern></defs>
 {land.features.map(({geometry:g},i)=>{
  const rings=g.type==="MultiPolygon"?g.coordinates.flat():g.coordinates
  const d=rings.map(r=>'M'+r.map(([lon,lat])=>x(lon)+','+y(lat)).join('L')+'Z').join('')
  return <g key={i}>{[48,30,14].map(n=><path key={n} d={d} fill="none" stroke="#729ac5" strokeOpacity=".09" strokeWidth={n}/>)}<path d={d} fill="#293a53" stroke="#829db7"/></g>
 })}
 <rect width={w} height={h} fill={`url(#${meshId})`}/>
 {heat&&<g className="heat-layer" pointerEvents="none">
  <defs>{['critical','warning'].map(s=><radialGradient id={'heat-'+s} key={s}>
   <stop stopColor={colors[s]} stopOpacity=".98"/><stop offset=".45" stopColor={s==='critical'?'#ff345c':'#ffac30'} stopOpacity=".55"/>
   <stop offset="1" stopColor={colors[s]} stopOpacity="0"/>
  </radialGradient>)}</defs>
  {hospitals.filter(f=>f.status!=='safe').map(f=><circle key={f.id} cx={x(f.lng)} cy={y(f.lat)} r={Math.max(32,unit*.088/Math.sqrt(zoom))*(f.status==='critical'?1.45:1)} fill={'url(#heat-'+f.status+')'}/>)}
 </g>}
 {w>370&&<text x="8%" y="54%" fill="#a9bfd8" className="sea-label">ARABIAN SEA</text>}
 {cities.filter(([name])=>preview||w>510||name!=="Kundapura").filter(([name])=>name!=="Karkala"||x(75.115)+52<w).map(([name,lat,lon])=><text key={name} x={x(lon)+(lon>75?Math.max(13,unit*.055):0)} y={y(lat)} textAnchor={lon<75?'end':'start'} fill="white" className="city-label">{name}</text>)}
 {routes.map((e,i)=>{
 const a=nodes.get(e.from_id),b=nodes.get(e.to_id)
 if(!a||!b)return null
 const sx=x(a.lng),sy=y(a.lat),tx=x(b.lng),ty=y(b.lat)
 const color=e.type==='spillover'?'#ff90aa':'#c8b7ff'
 if(e.trip){
  const k=bend(e.trip),mx=(sx+tx)/2-(ty-sy)*k,my=(sy+ty)/2+(tx-sx)*k
  const u=progress(e.trip)*2
  return <g key={i} pointerEvents="none" stroke={tint(e.trip)} strokeWidth="3">
   <polyline points={[sx,sy,mx,my,tx,ty].join(' ')} fill="none"/>
   <circle cx={mx+(u<1?sx-mx:tx-mx)*Math.abs(1-u)} cy={my+(u<1?sy-my:ty-my)*Math.abs(1-u)} r="5"/>
  </g>
 }
 if(frame!==undefined){
  const path='M'+sx+' '+sy+' Q'+((sx+tx)/2+(ty-sy)*.32)+' '+((sy+ty)/2-(tx-sx)*.32)+' '+tx+' '+ty
  return <g key={frame+'-'+i} className="arc" pointerEvents="none">
   <path d={path} fill="none" stroke={color} strokeWidth="2" pathLength="1"/>
   <circle cx={tx} cy={ty} r="9" fill="none" stroke={color}/>
  </g>
 }
 return <line key={i} className="route-line" x1={x(a.lng)} y1={y(a.lat)} x2={x(b.lng)} y2={y(b.lat)} stroke={e.type==='spillover'?'#ff90aa':'#c8b7ff'} strokeWidth="2" strokeDasharray="5 4"><title>{a.name} → {b.name}</title></line>
 })}
 {hospitals.slice().sort((a,b)=>priority(a)-priority(b)).map(f=>{
 const active=priority(f)===4,c=f.tint||colors[f.status],r=preview&&w<400?3:4
 return <g key={f.id} opacity={heat&&!active&&f.status==='safe'?.34:1} className='map-pin' transform={`translate(${x(f.lng)},${y(f.lat)})`} onClick={e=>{
 const p=drag.current
 if(onSelect&&(!p||Math.hypot(e.clientX-p[0],e.clientY-p[1])<5))onSelect(f.id)
 }}>
 {f.radius&&<circle pointerEvents="none" r={unit*f.radius/111} fill="none" stroke="#ffc163" strokeWidth="2"/>}
 <title>{f.name} · {f.drill||statusOf(f.status).label}{f.daysRemaining!=null&&' · '+f.daysRemaining+' days'}</title>
 {frame!==undefined&&f.stockout&&<circle key={frame} className="shock" r="14" fill="#fd426338" stroke="#ff849d"/>}
 <circle r="10" fill="transparent"/>
 {active&&preview&&<circle className="focus-wave" r="17" fill="none" stroke="white" opacity=".5"/>}{active&&<circle r="11" fill="#b399ff55" stroke="white" strokeWidth="2"/>}
 {f.status==='critical'&&<circle r={r+3} stroke={c} fill="#281829" strokeWidth="1.5"/>}
 {f.status==='warning'?<rect x={-r} y={-r} width={2*r} height={2*r} transform="rotate(45)" fill={c} stroke="#17152a"/>:<circle r={r+(f.status==='critical'?1:0)} fill={c} stroke="#17152a"/>}
 </g>})}
 {!preview&&<g transform={`translate(16,${h-16})`} fill="#fff" fontSize="11"><text y="-6">{zoom>3?2:10} km</text><path stroke="white" fill="none" d={`M0 -3V0H${unit*(zoom>3?2:10)/111}v-3`}/></g>}
 </svg>
 {!preview&&<><div className="map-buttons">{[[Plus,'Zoom in',()=>scale(zoom*1.6)],[Minus,'Zoom out',()=>scale(zoom/1.6)],[LocateFixed,'Reset map',()=>scale(1)]].map(([Icon,label,action])=><button key={label} aria-label={label} onClick={action}><Icon size={18}/></button>)}</div><span className="map-credit">Natural Earth</span></>}
 </div>
}

