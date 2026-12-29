import {useEffect,useRef,useState} from 'react'

export function useMotionPause(){
 const [paused,pause]=useState(()=>matchMedia('(prefers-reduced-motion: reduce)').matches)
 useEffect(()=>{
  const media=matchMedia('(prefers-reduced-motion: reduce)')
  const change=()=>pause(media.matches)
  media.addEventListener('change',change)
  return ()=>media.removeEventListener('change',change)
 },[])
 return [paused,pause]
}

function flare(){
 const sprite=document.createElement('canvas')
 sprite.width=sprite.height=48
 const ctx=sprite.getContext('2d')
 const g=ctx.createRadialGradient(24,24,0,24,24,24)
 g.addColorStop(0,'white')
 g.addColorStop(.12,'#fff2ff')
 g.addColorStop(.25,'#fbc1ff9e')
 g.addColorStop(1,'#d171ff00')
 ctx.fillStyle=g
 ctx.fillRect(0,0,48,48)
 return sprite
}

export default function ParticleFlow({paused}){
 const ref=useRef(null),control=useRef(null)
 useEffect(()=>{
  const canvas=ref.current,ctx=canvas.getContext('2d'),spark=flare()
  let seed=301
  const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296)
  const dust=Array.from({length:6500},(_,i)=>({
   v:rand(),lane:i%2?1:-1,x:rand()-.5,y:rand()-.5,size:rand(),speed:.01+rand()*.016
  }))
  const clusters=Array.from({length:92},(_,i)=>({
   v:rand(),lane:i%2?1:-1,phase:rand()*6.28,
   points:Array.from({length:4},()=>[rand()-.5,rand()-.5,rand()])
  }))
  let w,h,raf,last=0,time=0,stopped=true,mx=-500,my=-500,force=0
  function draw(){
   ctx.clearRect(0,0,w,h)
   const small=w<=760
   const amp=Math.min(w*(small?.365:.203),h*.26)
   const thickness=amp*.119
   const pitch=small?14:10.6
   const slope=small?.44:.56
   const radius=Math.min(w*.25,220)
   function sample(v,lane){
    const angle=v*pitch+time*.49+.55
    const offset=amp*lane*Math.sin(angle)
    let x=(small?w*.67:w*.75)+((small?.24:.47)-v)*h*slope+offset
    let y=v*h+offset*slope
    const dx=x-mx,dy=y-my
    const f=force*Math.max(0,1-(dx*dx+dy*dy)/(radius*radius))**2
    x+=f*(dx*.43-dy*.32)
    y+=f*(dy*.43+dx*.32)
    return {x,y,z:lane*Math.cos(angle)}
   }
   const pieces=[]
   for(let i=-72;i<432;i++){
    const v=i/360
    for(const lane of [-1,1]){
     const a=sample(v,lane),b=sample(v+1/360,lane)
     pieces.push({a,b,z:(a.z+b.z)/2,lane})
    }
    if(i%15===0){
     const a=sample(v,-1),b=sample(v,1)
     pieces.push({a,b,z:-.05,lane:0})
    }
   }
   pieces.sort((a,b)=>a.z-b.z)
   ctx.lineCap='round'
   function line(a,b,width,color,dy=0){
    ctx.strokeStyle=color
    ctx.lineWidth=width
    ctx.beginPath()
    ctx.moveTo(a.x,a.y+dy)
    ctx.lineTo(b.x,b.y+dy)
    ctx.stroke()
   }
   // Paint each tube in continuous layers, back strands first.
   for(const face of [-1,0,1]){
    const group=pieces.filter(p=>(!p.lane?0:p.z<0?-1:1)===face)
    for(let layer=0;layer<(face?5:1);layer++)for(const {a,b,z,lane} of group){
    if(!lane){
     line(a,b,thickness*.44,'#43276d')
     line(a,b,thickness*.25,'#9a6ad2')
     line(a,b,thickness*.06,'#d5a6ff',-thickness*.08)
     continue
    }
    const d=thickness*(.9+.12*z)
    const lit=48+z*15
    const hue=lane===1?268:282
    if(layer===0)line(a,b,d*1.9,'#b071ff09')
    if(layer===1)line(a,b,d,'hsl('+hue+' 57% '+(lit-19)+'%)')
    if(layer===2)line(a,b,d*.81,'hsl('+hue+' 64% '+(lit-7)+'%)',-d*.07)
    if(layer===3)line(a,b,d*.48,'hsl('+hue+' 73% '+lit+'%)',-d*.16)
    if(layer===4)line(a,b,d*.16,'hsl('+hue+' 84% '+(lit+11)+'%)',-d*.23)
    }
   }
   ctx.fillStyle='#ffdaff'
   for(const p of dust){
    const a=sample(((p.v+time*p.speed)%1)*1.4-.2,p.lane)
    const r=.6+p.size*1.7
    ctx.globalAlpha=(.24+.16*a.z)*p.size
    ctx.fillRect(a.x+p.x*thickness,a.y+p.y*thickness,r,r)
   }
   for(const c of clusters){
    const a=sample(c.v*1.24-.12,c.lane)
    let prev=a
    const phase=time*.82+c.phase
    for(const [dx,dy,s] of c.points){
     const x=a.x+thickness*(dx*4+.55*Math.cos(phase+s*4))
     const y=a.y+thickness*(dy*4+.55*Math.sin(phase+s*4))
     const p={x,y}
     ctx.globalAlpha=.28+.14*a.z
     line(prev,p,.8,'#edafff')
     const d=9+s*16
     ctx.globalAlpha=(.69+.26*a.z)*(.79+.21*Math.sin(phase+s*4))
     ctx.drawImage(spark,x-d/2,y-d/2,d,d)
     prev=p
    }
   }
   // Keep contrast around the wordmark and navigation as the strands rotate.
   ctx.globalAlpha=1
   ctx.globalCompositeOperation='destination-in'
   const mask=small?ctx.createLinearGradient(0,0,0,h):ctx.createLinearGradient(0,0,w,0)
   const stops=small?[[0,.09],[.085,.23],[.17,1],[.41,1],[.61,.08],[1,0]]:[[0,0],[.39,.04],[.56,1],[1,1]]
   for(const [pos,opacity] of stops)mask.addColorStop(pos,'rgba(0,0,0,'+opacity+')')
   ctx.fillStyle=mask
   ctx.fillRect(0,0,w,h)
   if(!small){
    const edge=ctx.createLinearGradient(0,0,0,h)
    for(const [pos,alpha] of [[0,.06],[.09,.22],[.21,1],[.8,1],[1,.08]])edge.addColorStop(pos,'rgba(0,0,0,'+alpha+')')
    ctx.fillStyle=edge
    ctx.fillRect(0,0,w,h)
   }
   ctx.globalCompositeOperation='source-over'
  }
  function frame(t){
   if(stopped)return
   raf=requestAnimationFrame(frame)
   if(t-last<32)return
   time+=Math.min(60,t-last)/1000
   last=t
   force+=(Number(mx>=0)-force)*.12
   draw()
  }
  control.current=stop=>{
   stopped=stop
   cancelAnimationFrame(raf)
   if(!stop)raf=requestAnimationFrame(frame)
  }
  function resize(){
   w=canvas.clientWidth;h=canvas.clientHeight
   const ratio=Math.min(devicePixelRatio,1.5,2200/Math.max(w,h))
   canvas.width=w*ratio;canvas.height=h*ratio
   ctx.scale(ratio,ratio)
   draw()
  }
  const move=e=>{if(!stopped){mx=e.clientX;my=e.clientY}}
  const leave=()=>{mx=my=-500}
  const observer=new ResizeObserver(resize)
  observer.observe(canvas)
  resize()
  window.addEventListener('pointermove',move)
  document.addEventListener('pointerleave',leave)
  return ()=>{
   cancelAnimationFrame(raf)
   observer.disconnect()
   window.removeEventListener('pointermove',move)
   document.removeEventListener('pointerleave',leave)
  }
 },[])
 useEffect(()=>control.current(paused),[paused])
 return <canvas ref={ref} className="particle-flow" aria-hidden="true"/>
}
