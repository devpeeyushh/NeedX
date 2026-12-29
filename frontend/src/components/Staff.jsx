import {LiveFeed,useLiveFeed} from './LiveFeed'
import {lazy,Suspense} from 'react'
const Logistics=lazy(()=>import('./Logistics'))
const Supply=lazy(()=>import("./Supply"))
const Planner=lazy(()=>import("./Planner"))
const Forecast=lazy(()=>import('./Forecast'))
const LiveNetwork=lazy(()=>import('./LiveNetwork'))
import {useEffect, useState, useRef, useMemo} from 'react'
import {Eye, EyeOff, ArrowRight, Package, ArrowLeftRight, ClipboardList, RefreshCw, LogOut} from 'lucide-react'
import ParticleFlow,{useMotionPause} from './ParticleFlow'
import ThemeToggle from './ThemeToggle'

const roles = {admin:'Hospital administrator', manager:'Inventory manager', viewer:'Viewer'}
const format = n => Number(n).toLocaleString('en-IN',{maximumFractionDigits:3})
const date = value => new Date(value).toLocaleString()
const primary = 'button button-primary'
const secondary = 'button button-secondary'

async function api(path, body, user) {
  const response = await fetch('/api/v1/staff/'+path, {
    method: body ? 'POST' : 'GET',
    headers: {'Content-Type':'application/json', 'X-NeedX':'staff', ...(user && {'X-Staff-Id':String(user.id)})},
    body: body===true ? undefined : body && JSON.stringify(body),
    redirect:'error'
  })
  const data = await response.json()
  if(!response.ok){
    const message = Array.isArray(data.detail) ? 'Check the form fields and try again.' : data.detail
    throw Object.assign(new Error(message), {status:response.status})
  }
  return data
}

function Access({run,busy,error,clear,Brand}) {
  const [paused,pause]=useMotionPause()
  const [visible,show]=useState(false)
  const [email,setEmail]=useState('')
  const heading=useRef(null)
  function change(next){
    show(false)
    setNew(false)
    clear('')
    tell('')
    switchMode(next)
    heading.current.focus()
  }
  const [mode,switchMode]=useState(0)
  const [settings,configure]=useState({})
  const [notice,tell]=useState('')
  const register=mode===1, reset=mode===2
  useEffect(()=>{api('access').then(configure).catch(()=>tell('Could not load email settings. Reload to retry.'))},[])
  function sendCode(event){
    const input=event.currentTarget.form.elements.email
    if(!input.reportValidity())return
    tell('')
    run(async()=>{
      await api('email-code',{email:input.value,purpose:reset?'reset':'verify'})
      tell('If eligible, check your email for a code. It expires in 15 minutes.')
    })
  }
  const [newHospital,setNew] = useState(false)
  function submit(event){
    event.preventDefault()
    const {email,password,verification,code,name,type,lat,lon} = Object.fromEntries(new FormData(event.currentTarget))
    const body = {email,password,verification}
    tell('')
    if(register){
      body.code = code.trim()
      if(newHospital) body.hospital = {name,type,lat:Number(lat),lon:Number(lon)}
    }
    run(async()=>{
      if(reset){
        await api('reset-password',body)
        change(0)
        tell('Password updated. Sign in again on each device.')
        return
      }
      await api(register?'register':'login',body)
      location.reload()
    })
  }
  const verification=settings.email&&<>
    <button className={secondary} type="button" onClick={sendCode}>{reset?'Send recovery code':'Send verification code'}</button>
    <label>Email code<input name="verification" required={reset||(register&&settings.required)} autoComplete="one-time-code" maxLength={64}/></label>
  </>
  return <div className="access">
    <ParticleFlow paused={paused}/>
    <div className="access-bar">
      <Brand/>
      <a href="/explore">← Explore</a>
      <ThemeToggle defaultDark/>
    </div>
    <form className="staff-form" onSubmit={submit}>
      <h1 ref={heading} tabIndex={-1}>{register?'Create account':reset?'Reset password':'Staff sign in'}</h1>
      <p>{register?'Use the invitation from your hospital.':reset?'Request a recovery code for your hospital email.':'Use your hospital email to continue.'}</p>
      <fieldset key={mode} disabled={busy} aria-busy={busy}>
        <label>Email<input required type="email" name="email" placeholder="name@hospital.org" value={email} onChange={e=>setEmail(e.target.value)} autoComplete="username"/></label>
        {mode!==0&&verification}
        {notice&&<p role="status">{notice}</p>}
        <div className="secret">
          <label>{reset?'New password':'Password'}<input required name="password" type={visible?'text':'password'} autoComplete={register||reset?'new-password':'current-password'} minLength={12} maxLength={128} placeholder={register||reset?'At least 12 characters':'Enter your password'}/></label>
          <button type="button" aria-label={visible?'Hide password':'Show password'} onClick={()=>show(!visible)}>{visible?<EyeOff size={19}/>:<Eye size={19}/>}</button>
        </div>
        {!mode&&settings.email&&<>
          <button type="button" className="access-link" onClick={()=>change(2)}>Forgot password?</button>
          <details><summary>Verify your email</summary>{verification}</details>
        </>}
        {register&&<>
          <label>Invitation code<input required name="code" type="password" autoComplete="off" minLength={12}/></label>
          <label className="staff-check"><input type="checkbox" checked={newHospital} onChange={e=>setNew(e.target.checked)}/>New hospital</label>
          {newHospital&&<>
            <label>Hospital name<input name="name" required minLength={2} maxLength={100}/></label>
            <label>Facility type<input name="type" required placeholder="Clinic" minLength={2} maxLength={60}/></label>
            <div className="staff-row">
              <label>Latitude<input name="lat" type="number" step="any" required min={-90} max={90}/></label>
              <label>Longitude<input name="lon" type="number" step="any" required min={-180} max={180}/></label>
            </div>
          </>}
        </>}
        {error&&<p role="alert">{error}</p>}
        <button className="access-submit" type="submit">
          {busy?'Please wait…':reset?'Update password':register?'Create account':'Sign in'}<ArrowRight aria-hidden="true" size={20}/>
        </button>
        <div className="access-switch">{!mode&&'Have an invitation? '}
          <button className="access-link" type="button" onClick={()=>change(mode?0:1)}>{mode?'Back to sign in':'Register'}</button>
        </div>
      </fieldset>
    </form>
    <div className="access-bar">
      <span>Training environment · Synthetic inventory</span>
      <button type="button" onClick={()=>pause(!paused)}>{paused?'Play motion':'Pause motion'}</button>
    </div>
  </div>
}

function StockForm({items,hospitals,transfer,submit,match,send,purchase,relief}){
  const [id,setId] = useState(relief?.medicine||items[0].id)
  const item = items.find(i=>i.id===id)
  const [request,setRequest] = useState(()=>crypto.randomUUID())
  function save(event){
    event.preventDefault()
    const form = event.currentTarget
    const values = Object.fromEntries(new FormData(form))
    const data = {medicine:id, units:Number(values.units), request_id:request}
    if(transfer) data.donor=Number(values.donor)
    else Object.assign(data,{kind:values.kind,note:values.note})
    submit(transfer?'transfers':'movements',data,()=>{
      form.elements.units.value=''
      if(!transfer) form.elements.note.value=''
      setRequest(crypto.randomUUID())
    })
  }
  return <div>
    <form className="surface staff-form" onSubmit={save}>
    <h2>{transfer?'Request stock':'Record stock change'}</h2>
    <label>Supply<select value={id} onChange={e=>setId(e.target.value)}>{items.map(i=><option key={i.id} value={i.id}>{i.name}</option>)}</select></label>
    <small>{format(item.available)} {item.unit} available here</small>
    {!transfer&&<small>Use Batches for dated receipts. Usage draws from the earliest unexpired lots first.</small>}
    {transfer?<label>Donor hospital<select required name="donor" defaultValue={relief?.donor||""}><option value="">Choose hospital</option>{hospitals.map(h=><option key={h.id} value={h.id}>{h.name}</option>)}</select></label>:
      <label>Change<select name="kind"><option value="receipt">Received stock</option><option value="usage">Used stock</option><option value="loss">Damaged or lost</option></select></label>}
    <label>Units<input required type="number" name="units" defaultValue={relief?.units} min={1} max={10000000} step={1}/></label>
    {!transfer&&<label>Reason or reference<input name="note" required maxLength={200} placeholder="Delivery reference or stock note"/></label>}
    <button className={primary}>{transfer?'Send request':'Save change'}</button>
    </form>
    {transfer&&<div className="surface manual-plan"><Suspense fallback={<p>Loading planner…</p>}>
      <Planner purchase={purchase} key={item.id} item={item} load={match} send={send}/>
    </Suspense></div>}
  </div>
}

function Audit({user,revision}){
  const [rows,show]=useState([])
  const [before,page]=useState(null)
  const [error,fail]=useState('')
  useEffect(()=>{
    let active=true
    api(before?'audit?before='+before:'audit',null,user).then(data=>{
      if(active){show(data);fail('')}
    }).catch(e=>{if(active)fail(e.message)})
    return ()=>{active=false}
  },[user,before,revision])
  return <section className="surface">
    <header className="surface-head"><h2>{user.regional?'Regional':'Hospital'} audit log</h2>
      <button className={secondary} disabled={!before} onClick={()=>page(null)}>Latest</button>
    </header>
    {error?<p className="notice" role="alert">{error}</p>:rows.length?rows.map(r=>
      <article className="staff-line" key={r.id}>
        <div><strong>{r.action}{r.reference&&' #'+r.reference}</strong><p>{r.hospital} · Staff #{r.actor}</p></div>
        <small>{date(r.occurred_at)}</small>
      </article>):<p className="empty">No entries on this page.</p>}
    {rows.length===50&&<button className={secondary} onClick={()=>page(rows.at(-1).id)}>Older events</button>}
  </section>
}

function Team({run,user}){
  const [role,setRole] = useState('viewer')
  const [code,show] = useState('')
  return <div className="surface staff-form">
    <h2>Invite staff</h2>
    <p>One person can use each code within 24 hours. Share it privately.</p>
    <label>Role<select value={role} onChange={e=>{setRole(e.target.value);show('')}}>
      <option value="viewer">Viewer · Read only</option><option value="manager">Inventory manager · Stock and transfers</option>
    </select></label>
    <button className={primary} onClick={()=>run(async()=>show((await api('invitations',{role},user)).code))}>Generate invitation</button>
    {code&&<label>One-time code<input readOnly value={code} onFocus={e=>e.target.select()}/></label>}
  </div>
}

function GapAlert({user,items,review}){
  const [summary,show]=useState(null)
  useEffect(()=>{
    let active=true
    api('forecast?horizon=7',null,user).then(({items:rows})=>{
      if(active)show({
          urgent:rows.filter(r=>r.gap>0),
          early:rows.filter(r=>!r.gap&&r.adaptive.cover!=null&&r.adaptive.cover<14),
          flags:rows.filter(r=>r.adaptive.alerts.length)
        })
    }).catch(()=>{if(active)show(false)})
    return ()=>{active=false}
  },[items,user])
  if(summary===false)return <p role="alert">Shortage check unavailable. Refresh to retry.</p>
  if(!summary)return null
  const {urgent,early,flags}=summary
  return <div role="status">{urgent.length>0&&<div className="gap-alert">
    <div><strong>7-day supply gap · {urgent.length} {urgent.length===1?'item':'items'}</strong>
      <p>{urgent[0].name} · {urgent[0].gap} {urgent[0].unit} short{urgent.length>1?' · +'+(urgent.length-1)+' more':''}</p>
    </div>
    <button className={secondary} onClick={()=>review('urgent')}>Review gaps</button>
  </div>}
  {(!!early.length||!!flags.length)&&<div className="monitor">
    {!!early.length&&<button className={secondary} onClick={()=>review('early')}>Under 14 days of adaptive cover ({early.length})</button>}
    {!!flags.length&&<button className={secondary} onClick={()=>review('signals')}>Review anomalies ({flags.length})</button>}
  </div>}</div>
}

function Workspace({user,run,expire}){
  const [review,setReview]=useState(false)
  const [draft,setDraft]=useState(null)
  function purchase(item){setDraft(item);setTab('Orders');notify('')}
  const [trip,pick]=useState()
  const [tab,setTab] = useState(new URLSearchParams(location.search).get('view')==='network'?'3D network':'Inventory')
  const [query,search] = useState('')
  const [data,setData] = useState(null)
  const [saved,notify] = useState('')
  const latest=useRef(0)
  const [stale,setStale]=useState(false)
  const auth=useMemo(()=>({scope:'staff'}),[])
  const feed=useLiveFeed(auth,()=>refresh().catch(e=>{
    if(e.status===401)expire()
    else setStale(true)
  }),expire)
  async function refresh(){
    const request=++latest.current
    const [items,hospitals,transfers,history] = await Promise.all(
      ['inventory','hospitals','transfers','movements'].map(path=>api(path,null,user)))
    if(request!==latest.current)return
    setStale(false)
    setData({items,hospitals,transfers,history})
  }
  useEffect(()=>{run(refresh)},[])
  function submit(path,body,done){
    notify('')
    run(async()=>{
      const result=await api(path,body,user)
      done?.(result)
      notify('Saved. Refresh to see the latest balances.')
      await refresh()
      notify('Saved and refreshed.')
    })
  }
  if(!data)return <button className={secondary} onClick={()=>run(refresh)}>Load inventory</button>
  const {items,hospitals,transfers,history}=data
  const canEdit=user.role!=='viewer'
  const match=canEdit?params=>api('plan?'+params,null,user):null
  const send=(body,reset)=>submit('plans',body,()=>{reset();setTab('Transfers');setReview(false)})
  const expiring=items.filter(i=>i.due||i.expired>0).length
  const actionCount=transfers.filter(t=>t.actions.some(a=>a!=='cancel')).length
  const filtered=items.filter(i=>i.name.toLowerCase().includes(query.trim().toLowerCase()))
  return <>
    <LiveFeed feed={feed}/>
    {stale&&<p role="alert" className="notice">Update failed. Refresh to retry.</p>}
    {tab!=='Forecast'&&<GapAlert user={user} items={items} review={mode=>{setReview(mode);setTab('Forecast');notify('')}}/>}
    {expiring>0&&tab!=='Batches'&&<div className="gap-alert" role="status">
      <strong>{expiring} {expiring===1?'supply has':'supplies have'} expired batches or stock due within 30 days</strong>
      <button className={secondary} onClick={()=>setTab('Batches')}>Review expiry</button></div>}
    <div className="staff-stats">
      {[[Package,'Supplies',items.length],[ClipboardList,'Out of stock',items.filter(i=>!i.available).length],[ArrowLeftRight,'Awaiting action',actionCount]].map(([Icon,title,value])=>
        <div className="dashboard-stat" key={title}><span className="surface-icon"><Icon size={19}/></span><div><span>{title}</span><strong>{value}</strong></div></div>)}
    </div>
    <div className="staff-row staff-controls">
      <div className="segmented">{['Inventory','Batches','Transfers','Logistics','Orders','Suppliers','History','Forecast','3D network',...(user.role==='admin'?['Team','Audit']:[])].map(label=>
        <button key={label} aria-pressed={tab===label} onClick={()=>{setReview(false);setDraft(null);pick(null);setTab(label);notify('')}}>{label}</button>)}</div>
      <button className={secondary} onClick={()=>run(refresh)}><RefreshCw size={15}/>Refresh</button>
    </div>
    {saved&&<p role="status" className="success-text">{saved}</p>}
    {['Batches','Orders','Suppliers'].includes(tab)&&<Suspense fallback={<p>Loading supplies…</p>}>
      <Supply key={tab} tab={tab} items={items} draft={draft} role={user.role}
        load={path=>api(path,null,user)} submit={submit} vendors={()=>setTab('Suppliers')}/>
    </Suspense>}
    {tab==='Forecast'&&<Suspense fallback={<p>Loading forecast…</p>}>
      <Forecast purchase={purchase} match={match} send={send} review={review} revision={items} load={days=>api('forecast?horizon='+days,null,user)}/>
    </Suspense>}
    {tab==='Logistics'&&<Suspense fallback={<p>Loading logistics…</p>}>
      <Logistics user={user} transfers={transfers} submit={submit} load={path=>api(path,null,user)}
        trip={trip} track={id=>{pick(id);setTab('3D network')}}/>
    </Suspense>}
    {tab==='3D network'&&<Suspense fallback={<p>Loading network…</p>}><LiveNetwork read={path=>api(path,null,user)} send={canEdit?send:null} track={trip} revision={feed.revision} load={()=>api('map',null,user)} staff={user.facility_id}
      simulate={params=>api('emergency?'+params,null,user)}
      draft={canEdit?leg=>{setDraft(leg);setTab('Transfers');notify('Review the simulated relief request before sending.')}:null}/></Suspense>}
    {tab==='Audit'&&<Audit user={user} revision={items}/>}
    {tab==='Team'&&<Team run={run} user={user}/>}
    {tab==='History'&&<section className="surface">
      <header className="surface-head"><h2>Stock history</h2></header>
      {!history.length&&<p className="empty">Receipts, usage, losses and deliveries will appear here.</p>}
      {history.map(row=><article className="staff-line" key={row.id}>
        <div><strong>{row.name} · {row.kind}</strong><p>{row.note}</p>{row.batches?.map((b,i)=><p key={i}>Batch {b.batch} · {b.units} {row.unit}</p>)}<small>{row.actor} · {date(row.recorded_at)}</small></div>
        <div><strong>{row.delta>0?'+':''}{format(row.delta)} {row.unit}</strong><p>Balance {format(row.balance)}</p></div>
      </article>)}
      {!!history.length&&history.length%50===0&&<button className={secondary} onClick={()=>run(async()=>{
        const older=await api('movements?before='+history.at(-1).id,null,user)
        if(!older.length)notify('End of history.')
        else setData({...data,history:history.concat(older)})
      })}>Older entries</button>}
    </section>}
    {['Inventory','Transfers'].includes(tab)&&<div className={canEdit?'staff-grid':''}>
      {canEdit&&<StockForm relief={tab==='Transfers'&&draft?.donor?draft:null} purchase={purchase} match={match} send={send} key={tab} items={items} hospitals={hospitals} transfer={tab==='Transfers'} submit={submit}/>}
      {tab==='Inventory'?<section className="surface">
        <header className="surface-head"><h2>Supply balances</h2><label className="search"><input type="search" value={query} onChange={e=>search(e.target.value)} aria-label="Search stock" placeholder="Search stock"/></label></header>
        <div className="table-scroll" role="region" aria-label="Hospital stock" tabIndex={0}>
          <table><thead><tr><th>Supply</th><th>On hand</th><th>Reserved</th><th>Available</th></tr></thead>
            <tbody>{filtered.map(item=><tr key={item.id}><th scope="row">{item.name}<br/><small>{item.unit}</small></th>
              <td>{format(item.stock)}{item.expired>0&&<small> · {item.expired} expired</small>}</td><td>{item.reserved}</td><td><strong>{format(item.available)}</strong></td></tr>)}</tbody>
          </table>
          {!filtered.length&&<p className="empty">No matching supplies.</p>}
        </div>
      </section>:<section className="surface">
        <header className="surface-head"><h2>Transfer requests</h2></header>
        {!transfers.length&&<p className="empty">No transfers for this hospital yet.</p>}
        {transfers.map(t=><article className="staff-line" key={t.id}>
          <div><small>#{t.id} · {t.status.toUpperCase()}{t.plan_id&&' · Plan '+t.plan_id.slice(0,8)}</small>
            <h3>{t.name} · {t.units} {t.unit}</h3><p>{t.sender} → {t.receiver}</p>
            {t.donor===user.facility_id&&t.status==='pending'&&<p>Available here · {format(items.find(i=>i.name===t.name)?.available)}</p>}
            <details><summary>Activity</summary>{t.history.map(h=><p key={h.status}>{h.status} · {date(h.at)}</p>)}</details>
          </div>
          <div className="staff-row">{(t.actions.includes('dispatch')||t.managed&&t.status==='dispatched')&&<button className={secondary}
            onClick={()=>{pick(t.id);setTab('Logistics')}}>{t.managed?'Delivery details':'Fleet dispatch'}</button>}
          {t.actions.filter(a=>a!=='receive'||!t.managed).map(action=><button key={action} className={['reject','cancel'].includes(action)?secondary:primary}
            onClick={()=>{if(confirm(action.toUpperCase()+' transfer #'+t.id+' for '+t.units+' '+t.unit+'?'))submit('transfers/'+t.id+'/'+action,{})}}>
              {action[0].toUpperCase()+action.slice(1)}</button>)}</div>
        </article>)}
      </section>}
    </div>}
  </>
}

export default function Staff({Brand}){
  const [user,setUser]=useState(null)
  const [busy,setBusy]=useState(true)
  const [error,setError]=useState('')
  async function run(work){
    setBusy(true)
    setError('')
    try{await work()}
    catch(e){
      if(e.status===401)setUser(null)
      setError(e.message)
    }finally{setBusy(false)}
  }
  useEffect(()=>{
    run(async()=>{
      try{setUser(await api('me'))}catch(e){if(e.status!==401)throw e}
    })
  },[])
  if(!user)return <Access {...{run,busy,error,Brand}} clear={setError}/>
  return <section className="wrap workspace staff">
    <div className="page-heading">
      <div><h1>{user.hospital}</h1>
        <p>{roles[user.role]} · {user.email} · Synthetic data</p></div>
      <div className="workspace-actions"><ThemeToggle/><button className={secondary} onClick={()=>{
          if(confirm('End all sessions, including this one?'))run(async()=>{await api('revoke',{},user);setUser(null)})
        }}>Sign out everywhere</button><button className={secondary} onClick={()=>run(async()=>{await api('logout',{});setUser(null)})}><LogOut size={16}/>Sign out</button></div>
    </div>
    {error&&<p className="notice" role="alert">{error}</p>}
    <fieldset disabled={busy} aria-busy={busy}>
      <Workspace key={user.id} user={user} run={run} expire={()=>{setUser(null);setError("Session ended. Sign in again.")}}/>
    </fieldset>
  </section>
}
