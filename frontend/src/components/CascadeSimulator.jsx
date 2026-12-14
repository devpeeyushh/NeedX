import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react'
import { Activity, ArrowRight, FlaskConical, Pause, Play, RotateCcw, X } from 'lucide-react'
import { compareSimulation } from '../api/simulate'
import {Counter,Present,EventStrip} from './Presentation'
import ThemeToggle from './ThemeToggle'
import MapLegend from './MapLegend'
import { Status } from './Status'
import { SCENARIOS } from '../data/scenarios'

const CommandMap = lazy(() => import('./CommandMap'))

const MODES = { withoutTransfers: 'Without transfers', withTransfers: 'With transfers' }
const HORIZON = 30
const METRICS = [
  ['affectedHospitals', 'Hospitals affected'],
  ['hospitalDaysWithoutStock', 'Hospital-days without stock'],
  ['transfers', 'Transfers completed'],
]

function StockoutChart({ result, day }) {
  const plot = useRef(null)
  const [width, setWidth] = useState(360)
  useEffect(() => {
    const observer = new ResizeObserver(([entry]) => setWidth(Math.max(220, Math.round(entry.contentRect.width))))
    observer.observe(plot.current)
    return () => observer.disconnect()
  }, [])
  const series = useMemo(() => Object.keys(MODES).map(mode =>
    result[mode].days.map(snapshot => snapshot.hospitals.filter(h => h.stockout).length)
  ), [result])
  const peak = Math.max(1, ...series.flat())
  const interval = Math.max(1, Math.ceil(peak / 4))
  const max = interval * Math.ceil(peak / interval)
  const height = 144
  const left = 34
  const right = width - 20
  const bottom = height - 24
  const top = 9
  const x = index => left + index / HORIZON * (right - left)
  const y = value => bottom - value / max * (bottom - top)
  const ticks = Array.from({ length: max / interval + 1 }, (_, index) => index * interval)
  const days = [0, 5, 10, 15, 20, 25, 30]

  return <div className="chart-block" ref={plot}>
    <h3>Hospitals without stock by day</h3>
    <div className="chart-legend"><span><i /> Without transfers</span><span><i /> With transfers</span></div>
    <svg viewBox={`0 0 ${width} ${height}`} role="img" aria-label={`Day ${day}: ${series[0][day]} hospitals without stock when transfers are off, ${series[1][day]} when transfers are on. Scrub the timeline to read another day.`}>
      {ticks.map(value => <g key={value}><line x1={left} y1={y(value)} x2={right} y2={y(value)} stroke="#e3e6ef" /><text x={left - 8} y={y(value) + 4} textAnchor="end">{value}</text></g>)}
      {days.map(value => <text key={value} x={x(value)} y={height - 6} textAnchor="middle">{value}</text>)}
      <line x1={x(day)} y1={top} x2={x(day)} y2={bottom} className="chart-cursor" />
      {series.map((values, index) => <g className={`chart-series series-${index}`} key={index}>
        <polyline points={values.map((value, i) => `${x(i)},${y(value)}`).join(' ')} />
        <circle cx={x(day)} cy={y(values[day])} r={4} />
      </g>)}
    </svg>
    <p className="chart-current">Day {day} · {series[0][day]} without transfers · {series[1][day]} with transfers</p>
  </div>
}

function Results({ result, day }) {
  const a = result.withoutTransfers.metrics
  const b = result.withTransfers.metrics
  const difference = a.hospitalDaysWithoutStock - b.hospitalDaysWithoutStock
  const outcome = difference === 0 ? 'The two runs had the same number of hospital-days without stock.' :
    `Transfers led to ${Math.abs(difference).toLocaleString()} ${difference > 0 ? 'fewer' : 'more'} hospital-days without stock.`
  return <section className="surface results" aria-labelledby="results-title">
    <header className="surface-head"><div><h2 id="results-title">30-day comparison</h2><p>{SCENARIOS[result.scenario].name} · Seed {result.seed}</p></div></header>
    <div className="results-body"><div><p className="result-outcome"><Activity size={19} /> {outcome}</p>
      <table><thead><tr><th scope="col">Outcome</th><th scope="col">Without transfers</th><th scope="col">With transfers</th></tr></thead>
      <tbody>{METRICS.map(([key, label]) => <tr key={key}><th scope="row">{label}</th><td><Counter value={a[key]}/><i className="outcome-bar" style={{width:100*a[key]/Math.max(1,a[key],b[key])+'%'}}/></td><td><Counter value={b[key]}/><i className="outcome-bar" style={{width:100*b[key]/Math.max(1,a[key],b[key])+'%'}}/></td></tr>)}</tbody></table>
      <a href="/how-it-works" className="text-link">How results are counted <ArrowRight size={15} /></a>
    </div><StockoutChart result={result} day={day} /></div>
  </section>
}

function HospitalHistory({ hospital, history, names, onClose }) {
  return <section className="sim-detail">
    <div className="detail-heading"><Status value={hospital.status} /><button className="icon-button" onClick={onClose} aria-label="Close simulation hospital details"><X size={19} /></button></div>
    <h3>{hospital.name}</h3>
    <p><strong>{hospital.daysRemaining ?? '—'} days</strong> · {hospital.criticalItem ?? 'No inventory'}</p>
    <h4>Activity through this day</h4>
    {history.length === 0 && <p className="muted">No deliveries, transfers, or demand spillover for this hospital yet.</p>}
    <ul className="history-list">{history.slice(0, 100).map(({ day, event }, index) => {
      const sending = event.from_id === hospital.id
      const peer = names.get(sending ? event.to_id : event.from_id)
      const description = event.type === 'delivery' ? `Supplier delivery · ${event.qty} days of ${event.medicine}` :
        event.type === 'intervention' ? `Stock transfer ${sending ? 'to' : 'from'} ${peer} · ${event.medicine}` :
          `Demand spillover ${sending ? 'to' : 'from'} ${peer} · ${event.medicine}`
      return <li key={index}><span>Day {day}</span>{description}</li>
    })}</ul>
    {history.length > 100 && <p className="muted">Showing the latest 100 hospital events.</p>}
  </section>
}

export default function CascadeSimulator() {
  const [scenario, setScenario] = useState(() => {
    const requested = new URLSearchParams(window.location.search).get('scenario')
    return Object.hasOwn(SCENARIOS, requested) ? requested : 'oxygen'
  })
  const [paired,pair]=useState(true)
  const [zone,setZone]=useState('north')
  const [loss,setLoss]=useState(40)
  const [delay,setDelay]=useState({flood:4,disruption:0})
  const [seed, setSeed] = useState(42)
  const [result, setResult] = useState(null)
  const [mode, setMode] = useState('withoutTransfers')
  const [day, setDay] = useState(0)
  const [playing, setPlaying] = useState(false)
  const [speed, setSpeed] = useState(1)
  const [selectedId, setSelectedId] = useState(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const request = useRef(null)
  const detail = useRef(null)
  const map = useRef(null)

  useEffect(() => () => request.current?.abort(), [])
  useEffect(() => {
    if (!playing || !result) return
    const timer = setInterval(() => setDay(value => Math.min(HORIZON, value + 1)), 850 / speed)
    return () => clearInterval(timer)
  }, [playing, speed, result])
  useEffect(() => { if (day === HORIZON) setPlaying(false) }, [day])

  const timeline = result?.[mode].days
  const snapshot = timeline?.[day]
  const names = useMemo(() => new Map(timeline?.[0].hospitals.map(h => [h.id, h.name])), [timeline])
  const hospital = snapshot?.hospitals.find(h => h.id === selectedId)
  const history = useMemo(() => selectedId && timeline ? timeline.slice(0, day + 1).flatMap(frame =>
    frame.events.filter(event => [event.f_id, event.from_id, event.to_id].includes(selectedId)).map(event => ({ day: frame.day, event }))
  ).reverse() : [], [selectedId, timeline, day])


  useEffect(()=>{
    const preview=new URLSearchParams(location.search).get('preview')
    if(preview&&/^([0-9]|[12][0-9]|30)$/.test(preview))start(null,Number(preview))
  },[])
  async function start(event,preview=null) {
    event?.preventDefault()
    const controller = new AbortController()
    request.current = controller
    setPlaying(false)
    setLoading(true)
    setError('')
    try {
      const data = await compareSimulation(scenario, Number(seed), controller.signal,{zone,loss:Number(loss),delay:Number(delay[scenario]||0)})
      setResult(data)
      pair(true)
      setMode('withoutTransfers')
      setDay(preview??0)
      setSelectedId(null)
      setPlaying(preview===null&&!window.matchMedia('(prefers-reduced-motion: reduce)').matches)
      requestAnimationFrame(() => {
        const heading = map.current
        heading?.focus({ preventScroll: true })
        if (heading) heading.scrollIntoView({ block: 'start' })
      })
    } catch (failure) {
      if (!controller.signal.aborted) setError(failure.message)
    } finally {
      if (!controller.signal.aborted) setLoading(false)
    }
  }

  function select(id) {
    setSelectedId(id)
    if (id && window.matchMedia('(max-width: 900px)').matches) {
      requestAnimationFrame(() => detail.current?.scrollIntoView({ block: 'start' }))
    }
  }

  return <section className="wrap workspace simulation">
    <div className="page-heading"><div><h1>Cascade Simulator</h1><p>Run the same 30-day scenario with and without hospital stock transfers.</p></div><div className="workspace-actions"><ThemeToggle/><a href="/how-it-works" className="button button-secondary">How it works <ArrowRight size={16} /></a></div></div>
    <form className="surface scenario-setup" onSubmit={start}>
      <fieldset disabled={loading}>
        <legend>Choose a scenario</legend>
        <div className="scenario-options">{Object.entries(SCENARIOS).map(([id, option]) => <label key={id} className={`scenario-option ${scenario === id ? 'chosen' : ''}`}>
          <span className="surface-icon"><option.Icon size={21} /></span><span><strong>{option.name}</strong><small>{option.description}</small></span><input type="radio" name="scenario" value={id} checked={scenario === id} onChange={() => setScenario(id)} />
        </label>)}</div>
        {scenario!=='oxygen'&&<div className="conditions">
          {scenario==='flood'&&<>
           <label>Flood zone<select value={zone} onChange={e=>setZone(e.target.value)}><option value="north">North of 13.25° N inclusive</option><option value="south">South of 13.25° N</option></select></label>
           <label>Stock lost (%)<input type="number" min="1" max="90" required value={loss} onChange={e=>setLoss(e.target.value)}/></label>
          </>}
          <label>Extra delivery delay (days)<input type="number" min="0" max="14" required value={delay[scenario]} onChange={e=>setDelay({...delay,[scenario]:e.target.value})}/></label>
          <small>{scenario==='flood'?'Illustrative area only. Loss and delay apply to all supplies in this zone.':'Applies across the network, in addition to the standard disruption.'}</small>
        </div>}
        <div className="run-row">
          <label className="seed-field">Simulation seed <input type="number" required min={0} max={2147483647} step={1} value={seed} onChange={event => setSeed(event.target.value)} /></label>
          <p>Both runs use the same starting stock and random inputs.</p>
          <button className="button button-primary" type="submit"><Play size={16} /> {loading ? 'Running comparison…' : result ? 'Run comparison again' : 'Run 30-day comparison'}</button>
        </div>
      </fieldset>
      {loading && <p className="run-message" role="status">Calculating both timelines…</p>}
      {error && <p className="run-message error-text" role="alert">{error} Try running the comparison again.</p>}
    </form>
    {!result && <div className="surface sim-empty"><span className="surface-icon"><FlaskConical size={23} /></span><div><strong>Run a scenario to open the playback map.</strong><p>The comparison tracks hospitals affected, days without stock, and completed transfers.</p></div></div>}
    {result && <>
      <section className="surface playback" ref={map} tabIndex={-1} aria-labelledby="playback-title">
        <header className="surface-head"><div><h2 id="playback-title">Scenario playback</h2><p>{SCENARIOS[result.scenario].name} · Day {day} of {HORIZON}{result.scenario!=='oxygen'&&' · '}{result.scenario==='flood'&&result.settings.zone+' · '+result.settings.loss+'% loss · '}{result.scenario!=='oxygen'&&'+'+result.settings.delay+' days delay'}</p></div>
          <div className="segmented" aria-label="Timeline shown on map"><button aria-pressed={paired} onClick={()=>pair(true)}>Side by side</button>{Object.entries(MODES).map(([id, label]) => <button key={id} type="button" aria-pressed={!paired&&mode === id} onClick={() => {pair(false);setMode(id)}}>{label}</button>)}</div><Present target={map}/>
        </header>
        <div className={paired?'sim-grid twin':'sim-grid'}>
          <div className="policy-maps">{(paired?Object.keys(MODES):[mode]).map(id=>{
           const frame=result[id].days[day]
           return <section key={id} aria-label={MODES[id]}>
            <div className="policy-label"><strong>{MODES[id]}</strong><span>{frame.hospitals.filter(f=>f.stockout).length} without stock</span></div>
            <div className="sim-map"><Suspense fallback={<span className="map-location" role="status">Loading map…</span>}><CommandMap policy={MODES[id]} frame={day} hospitals={frame.hospitals} selectedId={selectedId} onSelect={idToShow=>{setMode(id);select(idToShow)}} events={frame.events}/></Suspense></div>
           </section>
          })}</div>
          <aside className="sim-sidebar" ref={detail} aria-label="Simulation hospital information">
            <label className="hospital-select">Inspect a hospital · {MODES[mode]}<select value={selectedId ?? ''} onChange={event => select(event.target.value ? Number(event.target.value) : null)}>
              <option value="">Select hospital</option>{Array.from(names).sort((a, b) => a[1].localeCompare(b[1])).map(([id, name]) => <option key={id} value={id}>{name}</option>)}
            </select></label>
            {hospital ? <HospitalHistory hospital={hospital} history={history} names={names} onClose={() => select(null)} /> : <p className="empty">Select a hospital to see its estimated stock and activity history.</p>}
          </aside></div>
        <div className="map-footer"><MapLegend routes /></div>
        <EventStrip result={result} day={day} jump={n=>{setPlaying(false);setDay(n)}}/>
        <div className="playback-controls">
          <button className="button button-primary play-button" onClick={() => { if (day === HORIZON) setDay(0); setPlaying(value => !value) }}>{playing ? <Pause size={17} /> : <Play size={17} />}{playing ? 'Pause' : 'Play'}</button>
          <button className="icon-button" aria-label="Reset playback" onClick={() => { setPlaying(false); setDay(0) }}><RotateCcw size={18} /></button>
          <label className="timeline-control"><span>Day {day} <small> / {HORIZON}</small></span><input type="range" min="0" max={HORIZON} value={day} aria-label="Simulation day" onChange={event => { setPlaying(false); setDay(Number(event.target.value)) }} /></label>
          <label className="speed-control">Speed <select value={speed} onChange={event => setSpeed(Number(event.target.value))}><option value="0.5">0.5×</option><option value="1">1×</option><option value="2">2×</option></select></label>
        </div>
      </section>
      <Results key={JSON.stringify([result.scenario,result.seed,result.settings])} result={result} day={day} />
    </>}
  </section>
}
