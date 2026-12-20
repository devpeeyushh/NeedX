import {useEffect,useRef,useState} from 'react'

export default function Scanner({apply,delivery}){
  const [open,show]=useState(false)
  const [error,fail]=useState('')
  const video=useRef(null)
  const scan=useRef()
  scan.current=value=>{
    const valid=apply(value.trim())
    fail(valid?'':delivery?'Check the shipment number.':'Unknown code. Use a supply ID or a NeedX batch label.')
    if(valid)show(false)
    return valid
  }
  useEffect(()=>{
    if(!open)return
    let cancelled=false,stream,timer
    const stop=()=>stream?.getTracks().forEach(track=>track.stop())
    function unavailable(){
      stop()
      if(!cancelled){
        show(false)
        fail('Camera unavailable. Use a USB scanner or enter the code below.')
      }
    }
    async function start(){
      try{
        const reader=new BarcodeDetector()
        stream=await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:'environment'}}})
        if(cancelled)return stop()
        video.current.srcObject=stream
        await video.current.play()
        async function detect(){
          if(cancelled)return
          try{
            const [code]=await reader.detect(video.current)
            if(cancelled)return
            if(code){stop();show(false);scan.current(code.rawValue)}
            else timer=setTimeout(detect,250)
          }catch{unavailable()}
        }
        detect()
      }catch{unavailable()}
    }
    start()
    return ()=>{cancelled=true;clearTimeout(timer);stop()}
  },[open])
  return <div className="scanner">
    <button type="button" className="button button-secondary" onClick={()=>{fail('');show(!open)}}>{open?'Stop camera':'Scan QR or barcode'}</button>
    {open&&<video ref={video} muted playsInline aria-label="Point camera at label"/>}
    <form onSubmit={e=>{e.preventDefault();if(scan.current(e.currentTarget.elements.labelCode.value))e.currentTarget.reset()}}>
      <label>Label code<input name="labelCode" placeholder={delivery?'NX-…':'MED_01'} autoComplete="off" required maxLength="160"/></label>
      <button className="button button-secondary">Look up</button>
    </form>
    {error&&<p role="alert">{error}</p>}
  </div>
}
