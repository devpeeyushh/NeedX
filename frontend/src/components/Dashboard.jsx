import { useEffect, useMemo, useRef, useState } from 'react'
import { Activity, AlertCircle, ArrowLeftRight, ArrowRight, Building2, CircleCheck, ListFilter, MapPin, Package, Search, X } from 'lucide-react'
import { apiFetch, resetInventory } from '../api/client'
import { applyIntervention, fetchRecommendation, useNetwork } from '../api/hospitals'
import { STATUS } from '../utils/status'
import { Status } from './Status'
import CommandMap from './CommandMap'
import Operations, { Gauge } from './Operations'
import {LiveFeed,useLiveFeed} from './LiveFeed'
import {lazy,Suspense} from 'react'
const Forecast=lazy(()=>import('./Forecast'))
const LiveNetwork=lazy(()=>import('./LiveNetwork'))
import ThemeToggle from './ThemeToggle'
import MapLegend from './MapLegend'

const severityOrder = { critical: 0, warning: 1, safe: 2 }

function Inventory({ hospital, onClose }) {
  const dialog = useRef(null)
  const [query, setQuery] = useState('')
  useEffect(() => {
    dialog.current.showModal()
  }, [])
  const entries = Object.entries(hospital.fullInventory).filter(([name]) => name.toLowerCase().includes(query.trim().toLowerCase())).sort((a, b) => a[1].days - b[1].days)

  return <dialog ref={dialog} className="inventory-dialog" onClose={onClose} aria-labelledby="inventory-title"
    onKeyDown={event => {
      if (event.key === 'Escape') {
        event.preventDefault()
        dialog.current.close()
      }
    }}>
    <header className="surface-head"><div><h2 id="inventory-title">Facility inventory</h2><p>{hospital.name}</p></div><button className="icon-button" aria-label="Close inventory" onClick={() => dialog.current.close()}><X size={21} /></button></header>
    <label className="search inventory-search"><Search size={17} /><input type="search" placeholder="Search supplies" aria-label="Search supplies" value={query} onChange={e => setQuery(e.target.value)} /></label>
    <div className="table-scroll" tabIndex={0} role="region" aria-label="Stock by supply"><table>
      <thead><tr><th scope="col">Supply</th><th scope="col">Stock</th><th scope="col">Days remaining</th></tr></thead>
      <tbody>{entries.map(([name, item]) => <tr key={name}><th scope="row">{name}</th><td>{item.stock.toLocaleString()} {item.unit}</td><td>{item.days}<Gauge days={item.days}/></td></tr>)}
      {!entries.length && <tr><td colSpan={3}>No matching supplies.</td></tr>}</tbody>
    </table></div>
  </dialog>
}

function HospitalDetail({ source, hospital, onClose, onDonor, onApplied }) {
  const [recommendation, setRecommendation] = useState(null)
  const [donorId, setDonorId] = useState(null)
  const [request, setRequest] = useState({ busy: false, error: '', success: '' })
  const [recommendRevision, setRecommendRevision] = useState(0)
  const [recommendError, setRecommendError] = useState('')
  const [inventory, setInventory] = useState(false)

  useEffect(() => {
    if (hospital.status === 'safe') return
    const controller = new AbortController()
    setRecommendation(null)
    setRecommendError('')
    fetchRecommendation(hospital.id, controller.signal, source).then(setRecommendation).catch(error => {
      if (!controller.signal.aborted) setRecommendError(error.message)
    })
    return () => controller.abort()
  }, [hospital, recommendRevision, source])

  async function transfer(donor) {
    setRequest({ busy: true, error: '', success: '' })
    try {
      await applyIntervention(hospital.id, {
        fromHospitalId: donor.donor_id,
        item: recommendation.medicine_needed,
        units: donor.recommended_transfer_units,
      })
      setDonorId(null)
      onDonor(null)
      setRequest({ busy: false, error: '', success: `Moved ${donor.recommended_transfer_units.toLocaleString()} units from ${donor.donor_name}.` })
      onApplied()
    } catch (error) {
      setRequest({ busy: false, error: error.message, success: '' })
    }
  }

  const item = hospital.fullInventory[hospital.criticalItem]
  const donors = recommendation?.medicine_needed === hospital.criticalItem ? recommendation.best_interventions : []
  const donor = donors?.find(candidate => candidate.donor_id === donorId)
  return <section className="facility-detail">
    <div className="detail-heading"><Status value={hospital.status} /><button className="icon-button" aria-label="Close hospital details" onClick={onClose}><X size={18} /></button></div>
    <h3 tabIndex={-1}>{hospital.name}</h3><p className="muted">{hospital.type}</p>
    {item && <div className="reserve">
      <div><span>Lowest reserve</span><strong>{hospital.criticalItem}</strong><small>{item.stock.toLocaleString()} {item.unit.toLowerCase()} in stock</small></div>
      <div className="reserve-days">{hospital.daysRemaining}<small>days left</small><Gauge days={hospital.daysRemaining}/></div>
    </div>}
    <button className="button button-secondary inventory-button" onClick={() => setInventory(true)}><Package size={16} /> View inventory <ArrowRight size={15} /></button>
    {hospital.status !== 'safe' && <div className="donor-block"><h4><ArrowLeftRight size={16} /> Transfer options</h4>
      {recommendError && <><p role="alert">{recommendError}</p><button className="button button-secondary" onClick={() => setRecommendRevision(value => value + 1)}>Retry transfer options</button></>}
      {!recommendation && !recommendError && <p role="status">Looking for surplus stock…</p>}
      {recommendation && !donors?.length && <p>No nearby donor can fulfill the request while keeping its reserve.</p>}
      {!!donors?.length && <>
        <div className="donor-options">{donors.map(option => <button key={option.donor_id} type="button" aria-pressed={donorId === option.donor_id} disabled={request.busy}
          onClick={() => { setDonorId(option.donor_id); onDonor(option.donor_id) }}>
          <strong>{option.donor_name}</strong><span>{option.distance_km} km · {option.recommended_transfer_units.toLocaleString()} units</span>
        </button>)}</div>
        {source === apiFetch && donor && <button className="button button-primary" disabled={request.busy} onClick={() => transfer(donor)}>{request.busy ? 'Applying…' : 'Apply demo transfer'}</button>}
      </>}
    </div>}
    {request.error && <p className="error-text" role="alert">{request.error}</p>}
    {request.success && <p className="success-text" role="status">{request.success}</p>}
    {inventory && <Inventory hospital={hospital} onClose={() => setInventory(false)} />}
  </section>
}

export default function Dashboard() {
  const [source, setSource] = useState(null)
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  if (window.needxSample || new URLSearchParams(location.search).get('shared') !== '1') {
    return <InventoryDashboard source={apiFetch} />
  }

  async function connect(event) {
    event.preventDefault()
    const key = event.currentTarget.elements.key.value.trim()
    event.currentTarget.reset()
    setBusy(true)
    setMessage('')
    async function read(path, {signal} = {}) {
      const response = await fetch('/api/v1' + path, {
        signal, redirect: 'error', headers: {Authorization: 'Bearer ' + key}
      })
      if (response.status === 401) {
        setSource(null)
        setMessage('Invalid or expired reader key.')
        throw new Error('Access denied')
      }
      if (!response.ok) throw new Error('Shared inventory unavailable.')
      return response.json()
    }
    try {
      await read('/network?include_inventory=false')
      setSource({read, auth:{scope:'reader',key}})
    } catch (error) {
      if (error.message !== 'Access denied') setMessage('Cannot reach the shared API. Open the dashboard on the backend server.')
    } finally {
      setBusy(false)
    }
  }

  if (source) return <InventoryDashboard source={source.read} auth={source.auth} disconnect={() => setSource(null)}
    expire={()=>{setSource(null);setMessage('Invalid or expired reader key.')}} />
  return <section className="wrap workspace">
    <div className="page-heading"><div><h1>Shared inventory</h1><p>Read-only access to the synthetic hospital network.</p></div><ThemeToggle /></div>
    <form className="surface scenario-setup" onSubmit={connect}>
      <div className="run-row">
        <label className="search">Reader key<input type="password" name="key" autoComplete="off" required /></label>
        <button className="button button-primary" disabled={busy}>{busy ? 'Connecting…' : 'Connect'}</button>
        <a className="text-link" href="/dashboard">Open browser demo</a>
      </div>
      {message && <p role="alert" className="error-text">{message}</p>}
    </form>
  </section>
}

function InventoryDashboard({source, disconnect, auth, expire}) {
  const [heat,setHeat] = useState(false)
  const [resetError, setResetError] = useState('')
  const { hospitals, loading, error, refresh } = useNetwork({request: source})
  const [planning,plan]=useState(false)
  const [atlas,setAtlas]=useState(false)
  const feed=useLiveFeed(auth,refresh,expire)
  const [alerts, setAlerts] = useState([])
  const [alertsRevision, setAlertsRevision] = useState(0)
  const [alertsError, setAlertsError] = useState('')
  const [selectedId, setSelectedId] = useState(() => Number(new URLSearchParams(location.search).get('facility')) || null)
  const initialFacility = useRef(selectedId)
  useEffect(() => {
    if (initialFacility.current && hospitals.some(h => h.id === initialFacility.current)) {
      initialFacility.current = null
      select(selectedId)
    }
  }, [hospitals])
  const [donorId, setDonorId] = useState(null)
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState('all')
  const [tab, setTab] = useState('facilities')
  const side = useRef(null)
  const selection = useRef(null)
  const selected = hospitals.find(hospital => hospital.id === selectedId)
  const counts = hospitals.reduce((result, hospital) => { result[hospital.status] += 1; return result }, { safe: 0, warning: 0, critical: 0 })
  const sorted = useMemo(() => hospitals.slice().sort((a, b) => severityOrder[a.status] - severityOrder[b.status] || a.daysRemaining - b.daysRemaining), [hospitals])
  const visible = sorted.filter(h => (filter === 'all' || h.status === filter) && `${h.name} ${h.type}`.toLowerCase().includes(query.trim().toLowerCase()))
  const indexed = useMemo(() => new Map(hospitals.map(h => [h.id, h])), [hospitals])

  useEffect(() => {
    if (loading || error) return
    const controller = new AbortController()
    setAlertsError('')
    source('/alerts', { signal: controller.signal }).then(data => {
      setAlerts(data.sort((a, b) => severityOrder[a.severity] - severityOrder[b.severity]))
    }).catch(error => { if (!controller.signal.aborted) setAlertsError(error.message) })
    return () => controller.abort()
  }, [loading, error, hospitals, alertsRevision, source])

  function select(id, trigger) {
    setDonorId(null)
    setSelectedId(id)
    if (id) {
      selection.current = trigger
      requestAnimationFrame(() => {
        side.current?.querySelector('.facility-detail h3')?.focus({ preventScroll: true })
        if (window.matchMedia('(max-width: 900px)').matches) side.current?.scrollIntoView({ block: 'start' })
      })
    } else {
      const returnTarget = selection.current?.isConnected ? selection.current : side.current?.querySelector('.sidebar-tabs button[aria-pressed="true"]')
      returnTarget?.focus()
    }
  }

  return <section className="wrap workspace">
    <div className="page-heading"><div><h1>Command Center</h1><p>Track inventory risk and find nearby hospitals with surplus stock.</p></div><div className="workspace-actions"><ThemeToggle/>{document.querySelector('meta[name="needx-staff"]') && <a className="button button-secondary" href="/staff">Hospital workspace</a>}<a className="button button-secondary" href="/simulator">Open simulator <ArrowRight size={16} /></a></div></div>
    {disconnect && <LiveFeed feed={feed}/>}
    {disconnect && <div className="surface surface-head shared-actions">
      <p>PostgreSQL · Read-only synthetic inventory. Other pages use the browser demo.</p>
      <button className="button button-secondary" aria-expanded={planning} onClick={()=>plan(!planning)}>{planning?'Hide forecast':'Forecast'}</button>
      <button className="button button-secondary" aria-expanded={atlas} onClick={()=>setAtlas(!atlas)}>{atlas?'Hide network':'3D network'}</button>
      <button className="button button-secondary" onClick={refresh} disabled={loading}>Refresh</button>
      <button className="button button-secondary" onClick={disconnect}>Disconnect</button>
    </div>}
    {planning&&<div className="planning">
      <select aria-label="Forecast hospital" value={selectedId??''} onChange={e=>{setSelectedId(Number(e.target.value));setDonorId(null)}}>
        <option value="" disabled>Select a hospital</option>
        {sorted.map(h=><option value={h.id} key={h.id}>{h.name}</option>)}
      </select>
      {selected&&<Suspense fallback={<p>Loading forecast…</p>}>
        <Forecast match={params=>source('/plan/'+selected.id+'?'+params)} key={selected.id} revision={hospitals} load={days=>source('/forecast/'+selected.id+'?horizon='+days)}/>
      </Suspense>}
    </div>}
    {atlas&&<Suspense fallback={<p>Loading network…</p>}><LiveNetwork revision={feed.revision} load={()=>source('/map')}/></Suspense>}
    <div className="dashboard-stats">
      {[['Facilities', hospitals.length, Building2, ''], ['Stable', counts.safe, CircleCheck, 'safe'], ['At risk', counts.warning, Activity, 'warning'], ['Critical', counts.critical, AlertCircle, 'critical']].map(([label, value, Icon, tone]) =>
        <div key={label} className="dashboard-stat"><span className={`surface-icon tone-${tone}`}><Icon size={20} /></span><div><span>{label}</span><strong>{loading && !hospitals.length ? '–' : value}</strong></div></div>)}
    </div>
    {error && <div className="notice" role="alert">{error} <button className="button button-secondary" onClick={refresh}>Retry</button></div>}
    {!!sorted.length && <Operations hospitals={sorted} selectedId={selectedId} select={select} heat={heat} setHeat={setHeat}/>}
    <div className="dashboard-grid">
      <section className="surface map-surface" aria-labelledby="map-title">
        <header className="surface-head"><div><h2 id="map-title">Regional supply map</h2><p><MapPin size={13} /> Coastal Karnataka</p></div><span className="demo-label"><span /> Synthetic data</span></header>
        <div className="dashboard-map"><CommandMap heat={heat} hospitals={hospitals} selectedId={selectedId} activeDonorId={donorId} onSelect={select} />{loading && !hospitals.length && <span className="map-location" role="status">Loading network…</span>}</div>
        <div className="map-footer"><MapLegend />{heat&&<p className="heat-key">Larger pink areas mark critical reserves of 3 days or less. Amber marks up to 7 days. Select a pin for stock details.</p>}</div>
      </section>
      <aside className="surface hospital-sidebar" ref={side} aria-label="Hospital information">
        {selected && <HospitalDetail source={source} key={selected.id} hospital={selected} onClose={() => select(null)} onDonor={setDonorId} onApplied={refresh} />}
        <div className="sidebar-tabs" aria-label="Hospital views">
          <button aria-pressed={tab === 'facilities'} onClick={() => setTab('facilities')}>Facilities <span>{hospitals.length}</span></button>
          <button aria-pressed={tab === 'alerts'} onClick={() => setTab('alerts')}>Shortage alerts <span>{alerts.length}</span></button>
        </div>
        {tab === 'facilities' ? <>
          <div className="filters"><label className="search"><Search size={17} /><input type="search" aria-label="Search hospitals" placeholder="Search hospitals" value={query} onChange={e => setQuery(e.target.value)} /></label>
          <label className="select-filter"><ListFilter size={16} /><select aria-label="Filter by hospital status" value={filter} onChange={e => setFilter(e.target.value)}><option value="all">All statuses</option>{Object.entries(STATUS).map(([id, value]) => <option key={id} value={id}>{value.label}</option>)}</select></label></div>
          <div className="facility-list">{visible.length === 0 && !loading && <p className="empty">No matching hospitals.</p>}
            {visible.map(h => <button key={h.id} onClick={event => select(h.id, event.currentTarget)} aria-pressed={selectedId === h.id}>
              <div><strong>{h.name}</strong><small>{h.criticalItem ?? h.type}</small></div><Status value={h.status} />
            </button>)}</div>
        </> : <div className="facility-list alerts-list">
          {alertsError && <div className="empty alerts-error"><p role="alert">{alertsError}</p><button className="button button-secondary" onClick={() => setAlertsRevision(value => value + 1)}>Retry alerts</button></div>}
          {!alerts.length && !alertsError && <p className="empty">{loading ? 'Loading alerts…' : 'No shortage alerts.'}</p>}
          {alerts.map(alert => <button key={alert.id} onClick={event => select(alert.hospitalId, event.currentTarget)} aria-pressed={selectedId === alert.hospitalId}>
            <div><strong>{indexed.get(alert.hospitalId)?.name}</strong><small>{alert.message}</small></div><Status value={alert.severity} />
          </button>)}
        </div>}
      </aside>
    </div>
  {!disconnect && <div className="demo-reset">Demo transfers stay in this browser.<button className="button button-secondary" onClick={()=>{
    if(!confirm('Restore all sample stock and undo your demo transfers?'))return
    try { resetInventory(); setResetError(''); select(null); refresh() }
    catch(error) { setResetError(error.message) }
  }}>Reset inventory</button></div>}{resetError && <p className="error-text" role="alert">{resetError}</p>}</section>
}


