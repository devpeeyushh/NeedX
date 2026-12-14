import {useEffect,useRef} from 'react'
import {frame,cancelFrame} from 'motion'
import BrandMark from './BrandMark'

export default function ParticleGlobe({paused,pause}){
 const ref=useRef(null), playback=useRef(null)

 useEffect(()=>{
  const canvas=ref.current
  const ctx=canvas.getContext('2d')



  // Equal-area spiral samples form the shell. A second, diffuse layer orbits outside it.
  let seed=721
  const random=()=>((seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296)
  const count=innerWidth<650?12000:28000
  const points=new Float32Array(count*5)
  for(let i=0;i<count;i++){
   const y=1-2*(i+.5)/count,phi=i*2.39996323+random()*.016
   const r=Math.sqrt(1-y*y)
   points.set([r*Math.cos(phi),y,r*Math.sin(phi),random()<.14?1.03+random()*.23:1+(random()-.5)*.013,random()],5*i)
  }
  // Sample the actual vector paths so particles land precisely on the mark.
  const logo=canvas.nextElementSibling
  const paths=Array.from(logo.querySelectorAll('path,circle'))
  const motes=paths.flatMap(path=>{
   const length=path.getTotalLength()
   return Array.from({length:Math.ceil(length*25)},(_,i)=>{
    const point=path.getPointAtLength(i/25)
    const angle=random()*2*Math.PI,r=.22+random()*.23
    return [(point.x-12)/24,(point.y-12)/24,Math.cos(angle)*r,Math.sin(angle)*r,random()*.68]
   })
  })
  let ratio=0
  let image,side,time=0,elapsed=0,px=0,py=0,tx=0,ty=0
  function draw(){
   if(!image)return
   const data=image.data
   data.fill(0)
   const a=time*.12+px*.55,b=.38+py*.36+Math.sin(time*.22)*.11
   const ca=Math.cos(a),sa=Math.sin(a),cb=Math.cos(b),sb=Math.sin(b)
   const mid=side/2,scale=side*.386
   for(let i=0;i<points.length;i+=5){
    const u=points[i],v=points[i+1],w=points[i+2],radius=points[i+3],noise=points[i+4]
    const x=u*ca+w*sa,z0=w*ca-u*sa,y=v*cb-z0*sb,z=v*sb+z0*cb
    const ripple=Math.sin(v*8+u*4+time*.86)*.013+Math.cos(w*6+time*.44)*.009
    const size=scale*(radius+ripple)*(1+z*.065)
    const ix=Math.floor(mid+x*size),iy=Math.floor(mid+y*size)
    if(ix<0||iy<0||ix>=side-1||iy>=side-1)continue
    const light=Math.max(0,.48-.55*x-.36*y)
    const rim=Math.exp(-Math.abs(z-.065)*8)
    const brightness=(.32+.68*noise)*(.24+light*.76)*(.32+rim*1.5)*(radius>1.02?.52:1)*(Math.abs(z)>.84?.32:1)
    const offset=(iy*side+ix)*4
    const spark=Math.min(1,brightness*1.18)
    const alpha=255*spark
    data[offset]=130+spark*105;data[offset+1]=94+light*67+spark*64;data[offset+2]=255
    data[offset+3]+=alpha
    if(side>540||noise>.82){
     for(let j=1;j<=3;j++){
      const p=offset+4*((j&1)+(j>>1)*side)
      data[p]=data[offset];data[p+1]=data[offset+1];data[p+2]=data[offset+2];data[p+3]+=alpha*(side>720?.78:.42)
     }
    }
   }
   ctx.putImageData(image,0,0)
   const progress=Math.min(1,time/1.8)
   logo.style.opacity=Math.max(0,(progress-.61)/.39)
   if(progress===1)return
   ctx.fillStyle='#9ffaff'
   for(const [x,y,sx,sy,delay] of motes){
    const t=Math.max(0,Math.min(1,(time-delay)/.99))
    const d=(1-t)**2,angle=d*1.6
    const u=x*ratio*(1-d)+d*(sx*Math.cos(angle)-sy*Math.sin(angle))
    const v=y*ratio*(1-d)+d*(sy*Math.cos(angle)+sx*Math.sin(angle))
    ctx.globalAlpha=Math.min(1,t*4)*(1-progress**6)
    ctx.fillRect(mid+side*u,mid+side*v,1.6,1.6)
   }
   ctx.globalAlpha=1
  }
  function resize(){
   side=Math.min(1040,Math.round(canvas.clientWidth*Math.min(2,devicePixelRatio*1.5)))
   if(!side)return
   ratio=logo.getBoundingClientRect().width/canvas.getBoundingClientRect().width
   canvas.width=canvas.height=side
   image=ctx.createImageData(side,side)
   draw()
  }
  function tick({delta}){
   if(document.hidden)return
   elapsed+=delta
   if(elapsed<30)return
   time+=elapsed/1000;elapsed=0
   px+=(tx-px)*.09;py+=(ty-py)*.09
   draw()
  }
  function move(e){
   const rect=canvas.getBoundingClientRect()
   tx=(e.clientX-rect.left)/rect.width-.5
   ty=(e.clientY-rect.top)/rect.height-.5
  }
  function reset(){tx=ty=0}
  const observer=new ResizeObserver(resize)
  observer.observe(canvas)
  canvas.addEventListener('pointermove',move)
  canvas.addEventListener('pointerleave',reset)
  playback.current=stop=>{
   cancelFrame(tick)
   if(stop&&time<1.8){time=1.8;logo.style.opacity=1;draw()}
   if(!stop)frame.update(tick,true)
  }
  return ()=>{
   cancelFrame(tick);observer.disconnect()

   canvas.removeEventListener('pointermove',move)
   canvas.removeEventListener('pointerleave',reset)
  }
 },[])
 useEffect(()=>playback.current?.(paused),[paused])
 return <button type="button" className="emblem" aria-label={paused?'Play particle animation':'Pause particle animation'} onClick={()=>pause(!paused)}>
  <canvas ref={ref} aria-hidden="true"/><BrandMark/>
 </button>
}



