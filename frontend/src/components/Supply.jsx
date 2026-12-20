import {useEffect,useRef,useState} from 'react'
import Scanner from './Scanner'

const primary='button button-primary',secondary='button button-secondary'
const money=value=>Number(value).toLocaleString('en-IN',{style:'currency',currency:'INR'})
const date=value=>new Date(value).toLocaleDateString('en-IN',{timeZone:'Asia/Kolkata'})
function fields(event){
  event.preventDefault()
  return Object.fromEntries(new FormData(event.currentTarget))
}
function Dates({initial={}}){
  return <>
    <label>Batch number<input required maxLength={64} name="batch" defaultValue={initial.batch}/></label>
    <label>Manufactured<input required type="date" name="manufactured" defaultValue={initial.manufactured}/></label>
    <label>Expires<input required type="date" name="expires" defaultValue={initial.expires}/></label>
  </>
}
function Quantity({draft,required=true}){
  return <>
    <label>Quantity<input name="units" type="number" min={1} max={10000000} required defaultValue={draft?.units}/></label>
    <label>Unit cost in INR{!required&&' (optional)'}<input name="cost" type="number" min={0} step="0.01" required={required}/></label>
  </>
}
function Catalog({items,id,select}){
  return <label>Supply<select value={id} onChange={e=>select(e.target.value)}>
    {items.map(i=><option value={i.id} key={i.id}>{i.name} · {i.id}</option>)}
  </select></label>
}

function Batches({data:{lots,stats},items,submit,role}){
  const [entry,set]=useState({id:items[0].id,request:crypto.randomUUID()})
  const [filter,choose]=useState('all')
  const [message,tell]=useState('')
  const item=items.find(i=>i.id===entry.id)
  const list=lots.filter(l=>filter==='all'||(filter==='soon'?l.days>=0&&l.days<=30:filter==='expired'?l.days<0:l.medicine_id===entry.id))
  function scan(value){
    const [code,batch,manufactured,expires,...rest]=value.split('|')
    const id=code.toUpperCase()
    if(!items.some(i=>i.id===id)||rest.length||value.includes('|')&&(!batch||batch.length>64||
      ![manufactured,expires].every(d=>/^\d{4}-\d{2}-\d{2}$/.test(d))))return false
    set({id,batch,manufactured,expires,request:crypto.randomUUID()})
    choose('selected')
    tell('Label matched. Check the supply and dates before saving.')
    return true
  }
  function save(event){
    const {units,cost,...lot}=fields(event)
    submit('movements',{medicine:item.id,kind:'receipt',request_id:entry.request,
      note:'Batch receipt',units:Number(units),lot:{...lot,cost:cost||null}},()=>{
      set({id:item.id,request:crypto.randomUUID()});tell('');choose('selected')
    })
  }
  return <>
    <div className="supply-metrics">{[
      ['Expired on hand',lots.filter(l=>l.days<0).reduce((n,l)=>n+l.units,0)],
      ['Expired units discarded',stats.discarded],['Recorded loss',money(stats.loss_inr)],
      ['Loss units without cost',stats.unpriced],['Used in final 30 days',stats.used_soon]
    ].map(([name,value])=><div key={name}><small>{name}</small><b>{value}</b></div>)}</div>
    <div className="staff-grid lot-grid">
      <div className="surface staff-form">
        <h2>{role==='viewer'?'Look up stock':'Receive a batch'}</h2>
        <Scanner apply={scan}/>
        <details><summary>Supported label formats</summary>
          <p>Scan a supply ID such as MED_01 or a QR code with the ID, batch, manufacture date and expiry date.</p>
          <code>MED_01|A21|2026-01-01|2028-01-01</code>
        </details>
        {message&&<p role="status">{message}</p>}
        <Catalog items={items} id={item.id} select={id=>{set({id,request:crypto.randomUUID()});choose('selected');tell('')}}/>
        <small>{item.available} {item.unit} available · {item.undated} undated</small>
        {role!=='viewer'&&<form className="batch-entry" key={entry.request} onSubmit={save}>
          <Dates initial={entry}/><Quantity required={false}/>
          <button className={primary}>Save batch</button>
        </form>}
      </div>
      <section className="surface">
        <header className="surface-head"><div><h2>Batch register</h2><p>Earliest expiry first · India time</p></div>
          <select aria-label="Filter batches" value={filter} onChange={e=>choose(e.target.value)}>
            <option value="all">All batches</option><option value="selected">Selected supply</option>
            <option value="soon">Due within 30 days</option><option value="expired">Expired</option>
          </select>
        </header>
        {!list.length&&<p className="empty">No matching dated stock. Undated balances stay in Inventory.</p>}
        {list.map(l=><article className="staff-line" key={l.id}>
          <div><strong>{l.name} · {l.batch}</strong>
            <p>Made {l.manufactured} · Expires {l.expires}</p>
            <small>{l.medicine_id} · {l.units} {l.unit} · {l.cost==null?'Cost unknown':money(l.cost)+' each'}</small></div>
          <span className={'status-pill status-'+(l.days<0?'critical':l.days<=30?'warning':'safe')}>
            {l.days<0?'Expired · blocked':l.days===0?'Expires today':l.days+' days left'}
          </span>
          {l.days<0&&role!=='viewer'&&<button className={secondary} onClick={()=>{
            if(confirm('Record disposal of '+l.units+' units from '+l.batch+'?'))submit('movements',{
              medicine:l.medicine_id,units:l.units,kind:'loss',disposal:l.id,note:'Expired batch disposal',request_id:crypto.randomUUID()})
          }}>Record disposal</button>}
        </article>)}
      </section>
    </div>
  </>
}

function Vendors({data:{suppliers},role,submit}){
  const [edit,set]=useState(null)
  function save(event){
    const values=fields(event)
    submit(edit?'suppliers/'+edit.id:'suppliers',{...values,lead:Number(values.lead),active:!!values.active},()=>{
      event.target.reset();set(null)
    })
  }
  return <div className={role==='admin'?'staff-grid':''}>
    {role==='admin'&&<form className="surface staff-form" key={edit?.id} onSubmit={save}>
      <h2>{edit?'Edit supplier':'Add supplier'}</h2>
      <label>Supplier name<input name="name" required minLength={2} maxLength={100} readOnly={!!edit} defaultValue={edit?.name}/></label>
      <label>Contact<input required name="contact" minLength={2} maxLength={150} defaultValue={edit?.contact}/></label>
      <label>Lead time in days<input name="lead" type="number" min="0" max="365" required defaultValue={edit?.lead}/></label>
      <label className="staff-check"><input type="checkbox" name="active" defaultChecked={edit?.active??true}/>Active</label>
      <button className={primary}>Save supplier</button>
      {edit&&<button className={secondary} type="button" onClick={()=>set(null)}>Cancel edit</button>}
    </form>}
    <section className="surface">
      <header className="surface-head"><h2>Supplier directory</h2></header>
      {!suppliers.length&&<p className="empty">A hospital administrator can add suppliers here.</p>}
      {suppliers.map(v=><article className="staff-line" key={v.id}>
        <div><strong>{v.name}</strong><p>{v.contact}</p><small>{v.lead} days · {v.active?'Active':'Inactive'}</small></div>
        {role==='admin'&&<button className={secondary} onClick={()=>set(v)}>Edit</button>}
      </article>)}
    </section>
  </div>
}

function Orders({data:{suppliers,orders},items,role,submit,draft,vendors}){
  const active=suppliers.filter(v=>v.active)
  const [id,set]=useState(draft?.id||items[0].id)
  const [key,renew]=useState(()=>crypto.randomUUID())
  const [receive,open]=useState(null)
  const [saved,clear]=useState(false)
  function save(event){
    const v=fields(event)
    submit('purchases',{medicine:id,units:Number(v.units),cost:v.cost,supplier:Number(v.supplier),request_id:key},()=>{
      renew(crypto.randomUUID());clear(true)
    })
  }
  return <div className={role==='viewer'?'':'staff-grid'}>
    {role!=='viewer'&&<form key={key} className="surface staff-form" onSubmit={save}>
      <h2>Request purchase</h2>
      <small>Internal records only. Supplier communication happens separately.</small>
      {active.length?<><Catalog items={items} id={id} select={set}/>
        <label>Supplier<select name="supplier" required defaultValue="">
          <option value="">Choose supplier</option>
          {active.map(s=><option key={s.id} value={s.id}>{s.name} · {s.lead} days</option>)}
        </select></label>
        <Quantity draft={!saved&&draft?.id===id?draft:null}/>
        <button className={primary}>Request approval</button>
      </>:<button className={secondary} type="button" onClick={vendors}>View suppliers</button>}
    </form>}
    <section className="surface">
      <header className="surface-head"><h2>Purchase history</h2></header>
      {!orders.length&&<p className="empty">Approved purchases appear here alongside requests.</p>}
      {orders.map(o=>{
        const path='purchases/'+o.id+'/'
        const pending=o.status==='requested', ordered=o.status==='ordered'
        return <article className="staff-line" key={o.id}>
          <div><small>PO #{o.id} · {o.status.toUpperCase()} {o.overdue?'· OVERDUE':''}</small>
            <h3>{o.name} · {o.units} {o.unit}</h3>
            <p>{o.supplier} · {money(o.total)}</p>
            <small>Requested {date(o.created)}{o.expected&&' · Due '+o.expected}{o.received&&' · Received '+date(o.received)}</small>
          </div>
          <div className="staff-row">
            {pending&&role==='admin'&&<button className={secondary} onClick={()=>submit(path+'approve',true)}>Approve order</button>}
            {ordered&&role!=='viewer'&&<button className={secondary} onClick={()=>open(receive===o.id?null:o.id)}>Receive order</button>}
            {(pending&&role!=='viewer'||ordered&&role==='admin')&&<button className={secondary} onClick={()=>{
              if(confirm('Cancel purchase #'+o.id+'?'))submit(path+'cancel',true)
            }}>Cancel order</button>}
          </div>
          {ordered&&receive===o.id&&<form className="staff-form" onSubmit={event=>{
            submit(path+'receive',fields(event),()=>open(null))
          }}><Dates/><button className={primary}>Confirm receipt</button></form>}
        </article>
      })}
    </section>
  </div>
}

export default function Supply(props){
  const {tab,load,items}=props
  const [data,set]=useState(null)
  const [error,fail]=useState('')
  const request=useRef(load)
  request.current=load
  useEffect(()=>{
    let active=true
    request.current(tab==='Batches'?'batches':'purchasing').then(value=>{
      if(active){set(value);fail('')}
    }).catch(e=>{if(active)fail(e.message)})
    return ()=>{active=false}
  },[tab,items])
  const Panel={Batches,Orders,Suppliers:Vendors}[tab]
  return <div className="supply">
    {error?<p role="alert">{error} Refresh to retry.</p>:data?<Panel {...props} data={data}/>:<p role="status">Loading…</p>}
  </div>
}
