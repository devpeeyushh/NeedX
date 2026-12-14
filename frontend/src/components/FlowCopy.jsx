import {useEffect,useRef} from 'react'

function letters(text){
 return Array.from(text,(c,i)=><i key={i}>{c}</i>)
}

export default function FlowCopy({paused,children}){
 const ref=useRef()
 useEffect(()=>{
  if(paused||matchMedia('(prefers-reduced-motion: reduce)').matches)return
  const root=ref.current
  const glyphs=Array.from(root.querySelectorAll('i'))
  let frame=0
  function reset(){
   cancelAnimationFrame(frame)
   for(const el of glyphs)el.style.transform=''
  }
  function move(e){
   cancelAnimationFrame(frame)
   frame=requestAnimationFrame(()=>{
    const box=root.getBoundingClientRect()
    const x=e.clientX-box.left,y=e.clientY-box.top
    const transforms=glyphs.map(el=>{
     const dx=el.offsetLeft+el.offsetWidth/2-x,dy=el.offsetTop+el.offsetHeight/2-y
     const size=el.offsetHeight
     const radius=Math.max(86,size*1.35)
     const weight=Math.exp(-(dx*dx+dy*dy)/(radius*radius*.55))
     const lift=Math.min(22,size*.17)*weight
     return 'translate('+dx*weight*.09+'px,'+(-lift*Math.cos(dx/radius*3.4))+'px) rotate('+dx/radius*weight*12+'deg)'
    })
    glyphs.forEach((el,i)=>el.style.transform=transforms[i])
   })
  }
  root.addEventListener('pointermove',move)
  root.addEventListener('pointerleave',reset)
  root.addEventListener('pointercancel',reset)
  return ()=>{
   reset()
   root.removeEventListener('pointermove',move)
   root.removeEventListener('pointerleave',reset)
   root.removeEventListener('pointercancel',reset)
  }
 },[paused])
 return <div className="intro-copy" ref={ref}>
  <h1 aria-label="NeedX">{letters('Need')}<span>{letters('X')}</span></h1>
  <p><span className="spoken">Connecting healthcare. Protecting lives.</span><span aria-hidden="true">{letters('Connecting healthcare.')}<br/>{letters('Protecting lives.')}</span></p>
  {children}
 </div>
}
