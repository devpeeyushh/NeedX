import {Effects} from './components/Presentation'
import ParticleFlow from './components/ParticleFlow'
import ThemeToggle from './components/ThemeToggle'
import FlowCopy from './components/FlowCopy'
import {Pause,Play} from 'lucide-react'
import { lazy, Suspense, useEffect, useId, useState } from 'react'
import { ArrowDown, ArrowLeftRight, ArrowRight, ArrowUpRight, ChevronRight, Compass, Globe, Layers3, ChevronLeft, Radar } from 'lucide-react'
import BrandMark from './components/BrandMark'




const Staff = lazy(() => import('./components/Staff'))
const Home = lazy(() => import('./components/Network'))
const Dashboard = lazy(() => import('./components/Dashboard'))
const CascadeSimulator = lazy(() => import('./components/CascadeSimulator'))

const links = [['/home', 'Overview'], ['/dashboard', 'Command Center'], ['/simulator', 'Simulator'], ['/how-it-works', 'Methodology']]

function Brand() {
  return <a href="/explore" aria-label="Explore NeedX" className="brand"><span className="brand-icon"><BrandMark /></span><span>Need<span className="brand-x">X</span></span></a>
}

const sections = [
  ['/home', '3D homepage', 'Tour the hospitals and follow a shortage across the network.'],
  ['/dashboard', 'Command Center', 'Check stock levels and find hospitals that can share supplies.'],
  ['/simulator', 'Simulator', 'Run a disruption and compare outcomes with and without transfers.'],
  ['/how-it-works', 'Methodology', 'See how NeedX forecasts shortages and models transfers.'],
  ['/dashboard?shared=1', 'Shared Command Center', 'Review the latest inventory shared by participating hospitals.'],
  ['/staff?view=network', 'Live 3D network', 'Sign in to follow inventory changes on the hospital map.'],
].filter(([href])=>!window.needxSample || !href.includes('?'))

const destinations = [
  ['/?replay=1', 'Introduction'],
  ['/explore', 'Explore NeedX'],
  ...sections,
  ...window.needxSample ? [] : [['/staff', 'Staff administration']],
]

function StaffLogin(){
  return !window.needxSample && <a href="/staff" className="button staff-login">Staff login <ArrowUpRight size={16}/></a>
}

function Explore(){
  return <section className="directory">
    <div className="wrap">
      <h1>Explore NeedX</h1>
      {sections.map(([href,title,description],index)=>
        <a key={href} href={href}>
          <small aria-hidden="true">0{index+1}</small>
          <strong>{title}</strong>
          <span>{description}</span>
          <ArrowUpRight aria-hidden="true"/>
        </a>
      )}
    </div>
  </section>
}

function PageMenu({path}) {
  const id = useId()
  const params = new URLSearchParams(location.search)
  let current = path
  if (path === '/') current = '/?replay=1'
  if (path === '/dashboard' && params.get('shared') === '1') current += '?shared=1'
  if (path === '/staff' && params.get('view') === 'network') current += '?view=network'
  return <div className="page-menu">
    <button type="button" popoverTarget={id} aria-label="All pages" title="All pages"
      onClick={event=>{
        const button=event.currentTarget
        const rect=button.getBoundingClientRect()
        button.parentElement.style.setProperty('--menu-left', Math.max(12,rect.left)+'px')
        button.parentElement.style.setProperty('--menu-top', rect.bottom+6+'px')
      }}>
      <svg width="20" height="20" aria-hidden="true" fill="currentColor">
        {[4,10,16].map(y=><circle key={y} cx="10" cy={y} r="1.9"/>)}
      </svg>
    </button>
    <div popover="auto" id={id} role="navigation" aria-label="All pages">
      {destinations.map(([href,label])=>{
        return <a key={href} href={href} aria-current={current===href?'page':undefined}>
          {label}<ChevronRight size={16} aria-hidden="true"/>
        </a>
      })}
    </div>
  </div>
}

function Header({ path }) {
  return <header className="site-header"><div className="wrap nav">
    <div className="brand-row"><PageMenu path={path}/><Brand /></div>
    <nav aria-label="Main navigation">
      {links.map(([href, label]) => <a key={href} href={href} aria-current={path === href ? 'page' : undefined}>{label}</a>)}
    </nav>
    <div className="nav-cta"><span className="net-state">Sample network</span>{path!=='/staff' && <StaffLogin/>}</div>
  </div></header>
}

function Footer() {
  return <footer><div className="wrap footer-content">
    <Brand /><p>Hospital supply-chain simulation · Synthetic data</p>
    <a href="/how-it-works">Model methodology <ArrowRight size={14} /></a>
  </div></footer>
}

const steps = [
  [Layers3, 'Forecast how long stock will last', 'NeedX estimates daily demand from seven days of usage, with greater weight on recent days. Stock divided by estimated daily demand gives the forecast in days. The hospital’s lowest result sets its map status.'],
  [Globe, 'Model how shortages spread', 'When a facility runs out of a supply, some of its unmet demand shifts to the nearest facility with stock. The model uses straight-line distance and reduces spillover over longer distances.'],
  [ArrowLeftRight, 'Test stock transfers', 'In the transfer run, hospitals with seven days of supply or less can receive a 14-day package from a nearby donor. The donor must retain more than 21 days of supply. Command Center recommendations use a 30-day donor reserve.'],
]

function Methodology() {
  return <div className="wrap methodology">
    <div className="method-toolbar"><a href="/home" className="back-link"><ChevronRight size={14} /> Overview</a><ThemeToggle/></div>
    
    <h1>How NeedX works</h1>
    <p className="page-intro">A supply-chain model for exploring stockouts, demand spillover, and stock sharing across a synthetic hospital network.</p>
    <div className="method-grid">
      <div>{steps.map(([Icon, title, copy], index) => <article className="method-step" key={title}><span className="surface-icon"><Icon size={22} /></span>{index > 0 && <ArrowDown className="step-arrow" size={16} />}<div><h2>{title}</h2><p>{copy}</p></div></article>)}</div>
      <aside className="method-aside"><h2>Reading the comparison</h2><p>Both 30-day runs use the same starting inventory, demand seed, and supplier settings. The transfer policy is the only setting that changes.</p>
        <dl><dt>Hospitals affected</dt><dd>Unique hospitals that ended at least one day with zero stock of a modelled supply.</dd><dt>Hospital-days without stock</dt><dd>One count per hospital per day with at least one stocked-out supply, across days 1–30.</dd><dt>Transfers</dt><dd>Completed inter-hospital stock movements. Supplier deliveries are counted separately in the event history.</dd></dl>
        <p>The model uses synthetic inventory and represents transfers as immediate. It is intended for demonstration and exploration.</p>
      </aside>
    </div>
    <a className="button button-primary" href="/simulator">Try the simulator <ArrowRight size={17} /></a>
  </div>
}

export default function App() {
  let path = (window.needxSample ? new URLSearchParams(location.search).get("page")||"/" : window.location.pathname).replace(/\/$/, '') || '/'
  if(path==='/'){
    try { if(sessionStorage.getItem('needx:intro')&&!new URLSearchParams(location.search).has('replay')) path='/explore' }catch{}
  }
  const [phase,setPhase]=useState(path==='/'?'intro':'site')
  if(phase!=='intro'&&path==='/')path='/explore'
  const page = path==='/explore' ? ['/explore','Explore'] : path==='/staff' ? ['/staff','Hospital workspace'] : links.find(([href]) => href === path)
  useEffect(() => { document.title = path === '/' || path === '/home' ? 'NeedX — Hospital Supply Intelligence' : `${page?.[1] ?? 'Page not found'} · NeedX` }, [path, page])

  function enter(skip){
    if(phase==='site')return
    if(skip||matchMedia('(prefers-reduced-motion: reduce)').matches){
      complete()
    }else setPhase('zoom')
  }
  function complete(){
    try{sessionStorage.setItem('needx:intro','1')}catch{}
    const url=window.needxSample?'?page=/explore':'/explore'
    try{history.replaceState(null,'',url)}catch{location.replace(url);return}
    window.scrollTo(0,0)
    setPhase('site')
  }
  useEffect(()=>{
    if(phase!=='zoom')return
    const timer=setTimeout(complete,1250)
    return ()=>clearTimeout(timer)
  },[phase])
  return <>
    <Effects/>
    {phase!=="site"&&<Intro leaving={phase==="zoom"} enter={enter}/> }
    {phase!=="intro"&&<div className="application" inert={phase==="zoom"}>
    <a href="#main" className="skip">Skip to content</a>
    <Header path={path} />
    <main id="main" tabIndex={-1}>
      <Suspense fallback={<p className="wrap route-loading" role="status">Loading page…</p>}>
      {path === '/explore' && <Explore />}
      {path === '/staff' && (document.querySelector('meta[name=needx-staff]') ? <Staff /> : <section className="wrap editorial"><h1>Staff access</h1><p>Open the hospital server to sign in. This preview only includes sample data.</p></section>)}
      {path === '/home' && <Home />}
      {path === '/dashboard' && <Dashboard />}
      {path === '/simulator' && <CascadeSimulator />}
      {path === '/how-it-works' && <Methodology />}
      {!page && <section className="wrap editorial"><h1>Page not found</h1><a className="button button-primary" href="/home">Back to NeedX</a></section>}
      </Suspense>
    </main>
    <Footer />
    </div>}
  </>
}




function Intro({leaving,enter}){
 const [paused,pause]=useState(()=>matchMedia('(prefers-reduced-motion: reduce)').matches)
 useEffect(()=>{
  const media=matchMedia('(prefers-reduced-motion: reduce)')
  const change=()=>pause(media.matches)
  media.addEventListener('change',change)
  return ()=>media.removeEventListener('change',change)
 },[])
 return <main className={'intro'+(paused?' still':'')+(leaving?' leaving':'')}>
  <ParticleFlow paused={paused}/>
  <header><PageMenu path="/"/><BrandMark/><span>Coastal Karnataka / India</span><button className="skip-intro" onClick={()=>enter(true)}>Skip introduction <ArrowRight size={16}/></button><StaffLogin/></header>
  <div className="opening">
   <FlowCopy paused={paused||leaving}>
   <button onClick={()=>enter(paused)} className="entry" disabled={leaving}>Enter NeedX <ArrowRight/></button></FlowCopy>
  </div>
  <footer><span>Predicting supply shortages and helping hospitals coordinate.</span><button className="flow-toggle" onClick={()=>pause(!paused)}>{paused?<Play size={15}/>:<Pause size={15}/>}{paused?'Play motion':'Pause motion'}</button></footer>
 </main>
}
