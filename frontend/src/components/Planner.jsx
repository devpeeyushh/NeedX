import {useRef,useState} from 'react'

export default function Planner({item,load,send,purchase}){
  const [units,change]=useState(item.gap||'')
  const [strategy,choose]=useState('fewest')
  const [result,show]=useState(null)
  const [error,fail]=useState('')
  const [busy,wait]=useState(false)
  const sequence=useRef(0)
  function reset(){
    sequence.current++
    show(null)
    wait(false)
    fail('')
  }
  async function preview(event){
    event.preventDefault()
    reset()
    const revision=sequence.current
    wait(true)
    try{
      const plan=await load(new URLSearchParams({medicine:item.id,units,strategy}))
      if(sequence.current===revision)show({...plan,id:crypto.randomUUID()})
    }catch(e){
      if(sequence.current===revision)fail(e.message)
    }finally{
      if(sequence.current===revision)wait(false)
    }
  }
  function confirmPlan(){
    const legs=result.legs.map(({donor,units})=>({donor,units}))
    send({medicine:item.id,units:Number(units),strategy,legs,request_id:result.id},reset)
  }
  return <form className="planner" onSubmit={preview}>
    <h3>Transfer planner</h3>
    <p>{item.name} · {item.unit}</p>
    <label>Total shortage<input type="number" min="1" max="10000000" required value={units}
      onChange={e=>{reset();change(e.target.value)}}/></label>
    <label>Match by<select value={strategy} onChange={e=>{reset();choose(e.target.value)}}>
      <option value="fewest">Fewest donors</option>
      <option value="nearest">Shortest distance first</option>
    </select></label>
    <button className="button button-secondary" disabled={busy}>{busy?'Matching…':result?'Refresh matches':'Find donors'}</button>
    {error&&<p role="alert">{error}</p>}
    {result&&<div className="plan-result">
      <p role="status">{result.pending} pending · {result.purchases} in purchase orders · {result.incoming} approved or in transit · {result.needed} still needed</p>
      {!result.needed?<strong>Existing requests cover this shortage if fulfilled.</strong>:<>
        {result.legs.map(leg=><div className="plan-leg" key={leg.donor}>
          <strong>{leg.name}</strong><span>{leg.km} km · {leg.units} {item.unit}</span>
        </div>)}
        {result.remaining>0&&<strong>{result.remaining} units unmatched</strong>}
        {purchase&&result.remaining>0&&<button type="button" className="button button-secondary"
          onClick={()=>purchase({id:item.id,units:result.remaining})}>Draft purchase for unmatched units</button>}
        <p>Up to three hospitals · Straight-line distances · 30-day donor reserve</p>
        {send&&result.legs.length>0?<button className="button button-primary" type="button" onClick={confirmPlan}>
          Send {result.legs.length} {result.legs.length===1?'request':'requests'}
        </button>:!send&&<p>Read-only preview</p>}
        {send&&result.legs.length>0&&<p>Each donor approves separately. Stock stays unreserved until approval.</p>}
      </>}
    </div>}
  </form>
}
