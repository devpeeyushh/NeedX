import {useEffect,useRef,useState} from 'react'
import {Volume2,VolumeX} from 'lucide-react'

export default function Ambience({leaving}){
 const audio=useRef(null)
 const [enabled,setEnabled]=useState(false)
 const [error,setError]=useState(false)
 function toggle(){
  try{
   if(!audio.current){
    const context=new AudioContext()
    const volume=context.createGain()
    volume.gain.value=0
    volume.connect(context.destination)
    // Close, slightly detuned pairs give the sustained chord a slow natural beat.
    for(const [hz,level] of [[110,.35],[164.81,.2],[165.04,.15],[220,.12],[277.18,.09],[329.63,.06]]){
     const voice=context.createOscillator(),gain=context.createGain()
     voice.frequency.value=hz
     gain.gain.value=level
     voice.connect(gain).connect(volume)
     voice.start()
    }
    audio.current={context,volume}
   }
   if(!enabled)audio.current.context.resume().catch(()=>{setError(true);setEnabled(false)})
   setEnabled(!enabled)
  }catch{setError(true)}
 }
 useEffect(()=>{
  function adjust(){
   if(!audio.current)return
   const {context,volume}=audio.current
   const play=enabled&&!document.hidden&&!leaving
   volume.gain.setTargetAtTime(play?.09:0,context.currentTime,play?.32:.04)
  }
  adjust()
  document.addEventListener('visibilitychange',adjust)
  return ()=>document.removeEventListener('visibilitychange',adjust)
 },[enabled,leaving])
 useEffect(()=>()=>{audio.current?.context.close()},[])
 return <button className="sound" onClick={toggle} aria-pressed={enabled} disabled={error}>
  {enabled?<Volume2 size={17}/>:<VolumeX size={17}/>}
  {error?'Unavailable':enabled?'Sound on':'Sound off'}
 </button>
}

