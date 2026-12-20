import {useEffect, useRef, useState} from 'react'
import {Bell, Radio, X} from 'lucide-react'

function describe(event){
  if(event.kind==='logistics')return event.action+' · #'+event.reference
  if(event.kind==='purchasing')return event.action
  if(event.kind==='transfer') return 'Transfer #'+event.transfer+' · '+event.status
  if(event.kind==='stock'){
    const label={loss:'Loss recorded',receipt:'Stock received',usage:'Usage recorded'}
    return (label[event.action]||'Stock changed')+' · '+event.medicine
  }
  if(event.kind==='directory') return 'Hospital directory updated'
}

export function useLiveFeed(auth, onChange, onExpired){
  const [state,status]=useState('Connecting')
  const [notices,setNotices]=useState([])
  const [revision,bump]=useState(0)
  const handlers=useRef()
  handlers.current={onChange,onExpired}
  useEffect(()=>{
    if(!auth)return
    let done=false, socket, retry, timer, watchdog, attempt=0, polling
    // Match PostgreSQL stock_day() at midnight in India, including idle tabs.
    const stockDay=()=>Math.floor((Date.now()+330*60000)/86400000)
    let day=stockDay()
    let mapOnly=true
    function reload(){
      handlers.current.onChange()
      bump(n=>n+1)
    }
    function delayed(){
      status('Reconnecting')
      if(!polling)polling=setInterval(reload,15000)
    }
    function connect(){
      if(done)return
      const url=new URL('/api/v1/staff/live',location.href)
      url.protocol=location.protocol==='https:'?'wss:':'ws:'
      socket=new WebSocket(url)
      const deadline=()=>{
        clearTimeout(watchdog)
        watchdog=setTimeout(()=>socket.close(),35000)
      }
      deadline()
      socket.onopen=()=>socket.send(JSON.stringify(auth))
      socket.onmessage=({data})=>{
        if(done)return
        deadline()
        const event=JSON.parse(data)
        if(stockDay()!==day){
          day=stockDay()
          if(event.kind!=='sync')reload()
        }
        if(event.kind==='ping')return
        if(event.kind==='offline'){delayed();return}
        if(event.kind==='sync'){
          clearInterval(polling)
          polling=null
          attempt=0
          status('Live')
          reload()
          return
        }
        const message=describe(event)
        if(message){
          const time=new Date().toLocaleTimeString([], {hour:'2-digit',minute:'2-digit',second:'2-digit'})
          setNotices(list=>[{time,message},...list].slice(0,12))
        }
        if(event.kind!=='map')mapOnly=false
        // A batch of committed changes needs only one snapshot.
        if(!timer)timer=setTimeout(()=>{
          timer=null
          if(mapOnly)bump(n=>n+1)
          else reload()
          mapOnly=true
        },120)
      }
      socket.onclose=event=>{
        clearTimeout(watchdog)
        if(done)return
        if(event.code===4401){
          handlers.current.onExpired()
          return
        }
        delayed()
        retry=setTimeout(connect,Math.min(15000,750*2**attempt++))
      }
    }
    connect()
    return ()=>{
      done=true
      clearTimeout(watchdog)
      clearTimeout(retry)
      clearTimeout(timer)
      clearInterval(polling)
      socket.onopen=null
      socket.onclose=null
      socket.close()
    }
  },[auth])
  return {state,notices,revision,clear:()=>setNotices([])}
}

export function LiveFeed({feed}){
  const [open,show]=useState(false)
  const {notices,state}=feed
  return <div className="live-feed">
    <div className="live-strip">
      <strong className={state==='Live'?'connected':''}><Radio size={16}/>{state}</strong>
      <span role="status">{state!=='Live'?'Waiting for live updates':notices[0]?.message||'Listening for changes'}</span>
      <button className="button button-secondary" aria-expanded={open} onClick={()=>show(!open)}>
        <Bell size={16}/>Notifications ({notices.length})
      </button>
    </div>
    {open&&<section className="surface live-notices">
      <header className="surface-head"><h2>Recent updates</h2><button className="icon-button" aria-label="Close notifications" onClick={()=>show(false)}><X size={16}/></button></header>
      {notices.length?<><ol tabIndex={0} aria-label="Recent notifications">{notices.map(({time,message},i)=><li key={i}><small>{time}</small>{message}</li>)}</ol>
        <button className="button button-secondary" onClick={feed.clear}>Clear notifications</button></>:<p>No new updates this session.</p>}
    </section>}
  </div>
}
