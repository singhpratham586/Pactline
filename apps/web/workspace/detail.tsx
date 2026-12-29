import {useState} from "react"
import Link from "next/link"
import {ArrowLeft, ArrowRight, CalendarClock, Check, ChevronDown, CircleCheck, Clock3, FileCheck2, History, Mail, MessageSquare, PackageCheck, PenLine, Play, ShieldCheck, TriangleAlert} from "lucide-react"
import {motion,useReducedMotion} from "framer-motion"
import {can,draftFollowUp,formatDate,inWorkingHours,summarize,type Order,type Message,type Scenario,type Split} from "../../../packages/domain"
import {Avatar,Dialog,Empty,ErrorNote,Status,number,orderHref,shortStamp,useDesk} from "./ui"
import {Channels,Erp} from "./channels"
import "./detail.css"

export function Quote({message,split}:{message:Message;split?:Split}){
 const start=split?message.text.indexOf(split.quote):-1
 return <blockquote>{!split||start===-1?message.text:<>{message.text.slice(0,start)}<mark className={split.certainty}>{split.quote}</mark>{message.text.slice(start+split.quote.length)}</>}</blockquote>
}

export function Evidence({order:o,correct}:{order:Order;correct?:()=>void}){
 const [id,select]=useState("")
 const inbound=o.messages.filter(m=>m.direction==="inbound")
 const split=o.splits.find(s=>s.id===id)||o.splits.find(s=>!s.accepted&&s.certainty==="confirmed")||o.splits.at(-1)
 const message=inbound.find(m=>m.id===split?.messageId)||inbound.at(-1)
 const latest=inbound.at(-1)
 const [showNew,show]=useState(false)
 const current=(showNew||o.status==="manual")&&latest?latest:message
 const {remaining}=summarize(o)
 return <section className="pl-card pl-evidence">
  <div className="pl-between"><h2>Supplier evidence</h2>{correct&&!!latest&&<button className="pl-link" onClick={correct}><PenLine/> Correct</button>}</div>
  {current?<div className="pl-letter">
    <div className="pl-line"><span className="pl-square">{current.channel==="email"?<Mail/>:<MessageSquare/>}</span><span><b>{current.from}</b><small>{current.channel} · {shortStamp(current.at)} IST</small></span></div>
    <Quote message={current} split={split?.messageId===current.id?split:undefined}/>
    {message!==latest&&<button className="pl-link" onClick={()=>show(!showNew)}>{showNew?"View source":"View latest reply"}</button>}
  </div>:<p>No linked supplier replies yet.</p>}
  {!!o.splits.length&&<div className="pl-stack">
   <div className="pl-between"><h3>Delivery splits</h3><small>{number(remaining)} units outstanding</small></div>
   <div className="pl-splits">{o.splits.map(s=><button key={s.id} onClick={()=>{select(s.id);show(false)}} className={"pl-split "+s.certainty} aria-pressed={split?.id===s.id&&!showNew}>
    <span><i className="pl-dot"/>{s.certainty==="confirmed"?"Confirmed":"Tentative"}{s.date>o.needBy&&" · Late"}</span><b>{number(s.quantity)} units</b><span>{s.event==="shipment"?"Ships":"Due"} {formatDate(s.date)}</span><small>{s.received?s.received+" received":s.accepted?"Accepted":s.certainty==="tentative"?"Open":"Proposed"}</small>
   </button>)}</div>
   {o.followUp&&<small><CalendarClock/> Supplier to confirm by {formatDate(o.followUp)}. This is a follow-up date.</small>}
  </div>}
 </section>
}

const scenarios:Record<Scenario,string>={late:"Confirm remaining units late",partial:"Partial delivery",ambiguous:"Ambiguous date",changed:"Change delivery date",duplicate:"Duplicate reply",none:"No response"}
export function Review({order:o,receipt}:{order:Order;receipt?:()=>void}){
 const {data,pending,allowed,apply,show}=useDesk()
 const [scenario,choose]=useState<Scenario>("late")
 const [editor,edit]=useState<"draft"|"reject"|null>(null)
 const [text,write]=useState("")
 const disabled=pending||!allowed
 const {id,status}=o
 const {remaining,shortfall,promised,tentative,inconsistent}=summarize(o)
 const firm=o.splits.filter(s=>s.certainty==="confirmed"&&!s.accepted&&s.event==="delivery")
 const proposed=firm.reduce((a,s)=>a+s.quantity-s.received,0)
 const ontime=firm.filter(s=>s.date<=o.needBy).reduce((a,s)=>a+s.quantity-s.received,0)
 const contact=data.suppliers.find(s=>s.name===o.supplier)
 const permitted=!!contact?.verified&&!contact.optedOut
 const proposal=proposed>0&&["review","escalated"].includes(status)
 const waiting=status==="waiting"
 const response=scenario==="none"&&!waiting?"late":scenario
 const draft=status==="clarify"
 const closed=status==="closed"
 const rejection=can(data.role,"reject")&&(status==="review"||draft)
 const title=closed?"Case closed":waiting?"Awaiting supplier":draft?"Approve clarification":status==="escalated"?"Escalated to planning":proposal?"Review commitment":o.nextAction
 const mode=data.integrationMode?.email||"Simulated"
 const blocked=!permitted?"A verified, opted-in contact is required.":mode==="Unconfigured"?"Email delivery is unconfigured for this workspace.":o.attempts>=data.settings.maxAttempts?"The follow-up limit has been reached.":contact&&!inWorkingHours(contact,data.now)?"Outside supplier working hours. Review again between "+contact.quietEnd+":00 and "+contact.quietStart+":00 in "+contact.timezone+".":""
 const reduce=useReducedMotion()
 return <motion.section key={o.version} initial={reduce?false:{opacity:.3,y:3}} animate={{opacity:1,y:0}} transition={{duration:.2}} className="pl-card pl-review">
  <div className="pl-between"><span className="pl-kicker">{closed?"Outcome":"Next action"}</span><small>Version {o.version}</small></div>
  <h2>{title}</h2>
  {closed?<div className="pl-note good"><CircleCheck/>{remaining?o.reason:"All "+number(o.received)+" units received. The order is complete."}</div>:status==="escalated"?<div className="pl-note warn"><TriangleAlert/><div><b>{o.owner} · {formatDate(o.deadline||"")}</b><p>{o.reason}</p></div></div>:<p>{o.reason}</p>}
  {!closed&&<div className="pl-owner pl-line"><Avatar name={o.owner}/>{o.owner}{o.deadline&&<><span className="pl-vline"/><Clock3/>By {formatDate(o.deadline)}</>}</div>}
  {proposal&&<>
   <div className="pl-change">
   <div className="pl-between"><b>Proposed update</b><span className="pl-pill blue">Proposal</span></div>
   <div>Promised by {formatDate(o.needBy)}<span>{number(promised)} <ArrowRight/> <b>{number(promised+ontime)}</b></span></div>
   <div>At risk<span>{number(shortfall)} <ArrowRight/> <b>{number(Math.max(0,shortfall-ontime))}</b></span></div>
   </div>
   <p>Accept {firm.map(s=>number(s.quantity)+" for "+formatDate(s.date)).join(", ")}.{tentative>0&&" Leave "+number(tentative)+" tentative units open."}{proposed>ontime&&" Late units still leave an assembly shortfall."}</p>
   {inconsistent&&<ErrorNote>Split quantities exceed the outstanding balance. Review the evidence.</ErrorNote>}
   {can(data.role,"accept")&&<button className="pl-btn primary" disabled={disabled||inconsistent} onClick={()=>apply({type:"accept",id},"Commitment accepted")}><Check/> Accept {number(proposed)} units</button>}
  </>}
  {draft&&<>
    <div className="pl-letter">
    <div className="pl-between"><span className="pl-line"><Mail/><b>Follow-up</b></span><span className="pl-pill">{mode}</span></div>
    <small>To {contact?.email||"unverified contact"}</small>
    {editor==="draft"?<textarea aria-label="Draft text" maxLength={2000} rows={6} value={text} onChange={e=>write(e.target.value)}/>:<blockquote>{o.draft}</blockquote>}
    </div>
    {blocked&&<div className="pl-note warn">{blocked}</div>}
    {editor==="draft"?<div className="pl-buttons"><button disabled={disabled||!text.trim()||text.trim()===o.draft} className="pl-btn primary" onClick={async()=>{if(await apply({type:"edit",id,text},"Draft saved for review"))edit(null)}}>Save revision</button><button className="pl-btn" onClick={()=>edit(null)}>Cancel</button></div>:<>
      <small><ShieldCheck/> Approve this text and recipient once. {mode==="Live"?"This queues a real email.":"No supplier will be contacted."}</small>
      {can(data.role,"approve")?<button className="pl-btn primary" disabled={disabled||!!blocked||editor==="reject"} onClick={()=>apply({type:"approve",id},"Follow-up approved")}><FileCheck2/>Approve follow-up</button>:<p>Requires approval by an approver or administrator.</p>}
    </>}
  </>}
  {editor==="reject"?<><label>Reason for rejection<textarea maxLength={500} value={text} onChange={e=>write(e.target.value)}/></label><div className="pl-buttons"><button className="pl-btn danger" disabled={disabled||!text.trim()} onClick={async()=>{if(await apply({type:"reject",id,reason:text},"Proposal rejected"))edit(null)}}>Confirm rejection</button><button className="pl-btn" onClick={()=>edit(null)}>Cancel</button></div></>:!editor&&<div className="pl-buttons">
   {draft&&can(data.role,"edit")&&<button className="pl-btn" disabled={disabled} onClick={()=>{write(o.draft);edit("draft")}}><PenLine/>Edit draft</button>}
   {rejection&&<button className="pl-btn" disabled={disabled} onClick={()=>{write("");edit("reject")}}>Reject</button>}
  </div>}
  {status==="manual"&&can(data.role,"edit")&&permitted&&o.attempts<data.settings.maxAttempts&&
   (editor==="draft"?<><label>New clarification<textarea value={text} maxLength={2000} onChange={e=>write(e.target.value)}/></label>
    <div className="pl-buttons"><button className="pl-btn primary" disabled={disabled||!text.trim()} onClick={async()=>{if(await apply({type:"edit",id,text},"Draft saved for review"))edit(null)}}>Submit for approval</button><button className="pl-btn" onClick={()=>edit(null)}>Cancel</button></div>
   </>:<button className="pl-btn primary" disabled={disabled} onClick={()=>{write(draftFollowUp(o));edit("draft")}}>Draft clarification</button>)}
  {waiting&&<p>Follow-ups approved · {o.attempts} of {data.settings.maxAttempts}</p>}
  {data.isDemo&&allowed&&!closed&&!editor&&contact?.verified&&(waiting||status==="manual"||status==="monitoring"||status==="escalated")&&<div className="pl-stack pl-simulator">
   <label>Simulated supplier response<select value={response} onChange={e=>choose(e.target.value as Scenario)}>{Object.entries(scenarios).filter(([k])=>(k!=="none"||waiting)&&(k!=="duplicate"||o.messages.some(m=>m.direction==="inbound"))).map(([key,title])=><option key={key} value={key}>{title}</option>)}</select></label>
   <button disabled={disabled} className={"pl-btn"+(waiting?" primary":"")} onClick={()=>apply({type:"simulate",id,scenario:response},response==="none"?"No reply. Advance the clock to check reminders.":"Simulation recorded")}><Play/>Simulate reply</button>
   {waiting&&<button className="pl-link" onClick={()=>show("clock")}><Clock3/> Advance clock</button>}
  </div>}
  {receipt&&can(data.role,"receipt")&&["monitoring","escalated"].includes(status)&&<button className="pl-btn primary" disabled={disabled} onClick={receipt}><PackageCheck/> Record delivery</button>}
  {closed&&<Link href={"/app/activity?q="+encodeURIComponent(id)} className="pl-btn"><History/>View audit trail</Link>}
 </motion.section>
}
export function Timeline({order:o}:{order:Order}){
 const {data}=useDesk()
 const events=data.events.filter(e=>e.orderId===o.id)
 return <section className="pl-card">
  <div className="pl-between"><h2>Case history</h2><Link className="pl-link" href={"/app/activity?q="+encodeURIComponent(o.id)}>Audit trail <ArrowRight/></Link></div>
  <div className="pl-timeline">{events.slice(0,5).map(e=><div key={e.id}><strong>{e.action}</strong><small>{shortStamp(e.at)} IST · {e.actor}</small><p>{e.detail}</p></div>)}</div>
  {!events.length&&<small>No recent case events.</small>}
  {!!o.approvals.length&&<details><summary>Decisions ({o.approvals.length})</summary>
   {[...o.approvals].reverse().map((a,i)=><div className="pl-record" key={i}><b>{a.actor} · {a.action} · v{a.version}</b><small>{shortStamp(a.at)} IST {a.to&&" · "+a.to}</small><p>{a.text}</p>{a.evidence&&<code>{a.evidence}</code>}</div>)}
  </details>}
  {!!o.revisions.length&&<details><summary>Previous splits ({o.revisions.length})</summary>{o.revisions.map((list,i)=><div key={i} className="pl-record">{list.map(s=><p key={s.id}>{s.quantity} · {formatDate(s.date)} · {s.certainty} — {s.quote}</p>)}</div>)}</details>}
  <details><summary>Messages ({o.messages.length})</summary>
   {[...o.messages].reverse().map(m=><div key={m.id} className="pl-record"><b>{m.from}</b><small>{shortStamp(m.at)} IST · {m.channel}</small><Quote message={m}/><code>{m.id}</code></div>)}
  </details>
 </section>
}
export function Correction({order:o,close}:{order:Order;close:()=>void}){
 const {apply,pending,allowed,error}=useDesk()
 const possible=o.messages.filter(m=>m.direction==="inbound").reverse()
 const [messageId,select]=useState(possible[0]?.id)
 const [quote,setQuote]=useState("")
 const [quantity,qty]=useState("")
 const [date,day]=useState("")
 const [certainty,change]=useState<"confirmed"|"tentative">("tentative")
 const message=possible.find(m=>m.id===messageId)
 return <Dialog title="Correct extraction" close={close}>
 {error&&<ErrorNote>{error}</ErrorNote>}
 <label>Source message<select value={messageId} onChange={e=>{select(e.target.value);setQuote("")}}>{possible.map(m=><option key={m.id} value={m.id}>{m.from} · {shortStamp(m.at)}</option>)}</select></label>
 <p>{message?.text}</p>
 <form className="pl-stack" onSubmit={async e=>{e.preventDefault();if(await apply({type:"correct",id:o.id,quantity:+quantity,date,certainty,quote,messageId},"Correction recorded for review"))close()}}>
 <label>Exact supporting quote<textarea value={quote} onChange={e=>setQuote(e.target.value)} placeholder="Copy the supporting words from the message" required/></label>
 <div className="pl-fields"><label>Units<input type="number" min={1} max={summarize(o).remaining} required value={quantity} onChange={e=>qty(e.target.value)}/></label><label>Delivery date<input type="date" required value={date} onChange={e=>day(e.target.value)}/></label></div>
 <label>Certainty<select value={certainty} onChange={e=>change(e.target.value as typeof certainty)}><option value="tentative">Tentative</option><option value="confirmed">Confirmed</option></select></label>
 {!message?.text.includes(quote)&&<ErrorNote>Quote must match the selected message exactly.</ErrorNote>}
 <button disabled={pending||!allowed||!quote.trim()||!message?.text.includes(quote)} className="pl-btn primary">Submit correction</button>
 </form></Dialog>
}
function Receipt({order:o,close}:{order:Order;close:()=>void}){
 const {apply,pending,allowed,error}=useDesk()
 const {remaining}=summarize(o)
 const splits=o.splits.filter(s=>s.received<s.quantity&&s.accepted)
 const [splitId,select]=useState("")
 const [quantity,qty]=useState(String(splits[0]?Math.min(remaining,splits[0].quantity-splits[0].received):remaining))
 const selected=splits.find(s=>s.id===splitId)
 const max=selected?Math.min(remaining,selected.quantity-selected.received):remaining
 return <Dialog title="Record receipt" close={close}>
 {error&&<ErrorNote>{error}</ErrorNote>}
 <p>{o.lineId} · {o.item}</p>
 <form className="pl-stack" onSubmit={async e=>{e.preventDefault();if(await apply({type:"receipt",id:o.id,quantity:+quantity,...(splitId?{splitId}:{})},"Receipt saved"))close()}}>
 {!!splits.length&&<label>Allocate to<select value={splitId} onChange={e=>{select(e.target.value);const s=splits.find(s=>s.id===e.target.value);qty(String(s?s.quantity-s.received:remaining))}}><option value="">Earliest accepted delivery first</option>{splits.map(s=><option key={s.id} value={s.id}>{s.quantity-s.received} units · {formatDate(s.date)}</option>)}</select></label>}
 <label>Units received<input data-focus type="number" min={1} max={max} required value={quantity} onChange={e=>qty(e.target.value)}/></label>
 <small>{number(o.received)} already received · {number(remaining)} outstanding</small>
 <div className="pl-note"><PackageCheck/>Record only goods physically received on this line.</div>
 <div className="pl-buttons end"><button type="button" className="pl-btn" onClick={close}>Cancel</button><button disabled={!allowed||pending} className="pl-btn primary">Save receipt</button></div>
 </form></Dialog>
}
export default function Detail({order:o}:{order:Order}){
 const {data,pending,allowed,apply,error}=useDesk()
 const [modal,show]=useState("")
 const [reason,write]=useState("")
 const close=()=>show("")
 const receipt=()=>show("receipt")
 const {quantity,id,received,status}=o
 const {remaining,promised,shortfall}=summarize(o)
 const closed=status==="closed"
 const accepting=status==="review"&&!o.splits.some(s=>s.accepted)
 const reroute=()=>{if(sessionStorage.getItem("queue-position")&&window.history.length>1)window.history.back();else window.location.assign("/app/today")}
 return <>
 <div className="pl-between pl-detail-crumb"><button className="pl-link" onClick={reroute}><ArrowLeft/> Back to queue</button><Link className="pl-link" href={"/app/activity?q="+encodeURIComponent(id)}><History/> Activity</Link></div>
 <div className="pl-intro"><div><div className="pl-line"><h1>{id}</h1><Status order={o}/></div><p>{o.supplier} · {o.item}</p></div>
 <div className="pl-buttons">{can(data.role,"receipt")&&!closed&&remaining>0&&<button disabled={!allowed||pending} onClick={receipt} className={"pl-btn"+(status==="escalated"||status==="monitoring"?" primary":"")}><PackageCheck/> Record receipt</button>}</div>
 </div>
 <section className="pl-card pl-summary">
 <div className="pl-terms">{[["Order quantity",number(quantity)+" units"],["Original due",formatDate(o.due)],["Assembly needs",formatDate(o.needBy)],["Owner",o.owner]].map(([label,value])=><div key={label}><small>{label}</small><b>{value}</b></div>)}</div>
 <div className="pl-meter"><span style={{width:received/quantity*100+"%"}}/><span style={{width:promised/quantity*100+"%"}}/><span style={{width:shortfall/quantity*100+"%"}}/></div>
 <div className="pl-between pl-calc"><strong>{accepting?"Proposal pending · ":""}{number(promised)} promised by {formatDate(o.needBy)} · {number(shortfall)} at risk · {number(received)} received</strong><small>{o.lineId}</small></div>
 </section>
 <div className="pl-detail">
 <Evidence key={o.messages.filter(m=>m.direction==="inbound").at(-1)?.id} order={o} correct={!closed&&allowed&&can(data.role,"correct")?()=>show("correct"):undefined}/>
 <div className="pl-stack pl-side"><Review order={o} receipt={receipt}/><Channels order={o}/><Erp order={o}/>
 {!closed&&can(data.role,"close")&&<button className="pl-link" disabled={!allowed} onClick={()=>show("close")}>Close issue with reason</button>}
 </div>
 <div className="pl-stack pl-history">
 {!!o.receipts.length&&<section className="pl-card"><h2>Receipts</h2>{[...o.receipts].reverse().map(r=><div className="pl-between" key={r.id}><span><b>{number(r.quantity)} units</b><small> · {r.actor}</small></span><small>{shortStamp(r.at)} IST</small></div>)}</section>}
 <Timeline order={o}/>
 </div>
 </div>
 {modal==="receipt"&&<Receipt order={o} close={close}/>}
 {modal==="correct"&&<Correction order={o} close={close}/>}
 {modal==="close"&&<Dialog title="Close outstanding issue" close={close}>
 {error&&<ErrorNote>{error}</ErrorNote>}<p>{number(remaining)} outstanding units will remain unreceived. This stops all reminders.</p><label>Reason for closure<textarea data-focus maxLength={500} value={reason} onChange={e=>write(e.target.value)}/></label>
 <button className="pl-btn danger" disabled={!allowed||pending||!reason.trim()} onClick={async()=>{if(await apply({type:"close",id,reason},"Issue closed"))close()}}>Close issue</button></Dialog>}
 </>
}
