import {useState} from "react"
import Link from "next/link"
import {Download, Paperclip, ArrowRight, Check, CircleCheck, Clock3, FileText, Link2, Mail, Phone, RefreshCw, RotateCcw, Search, ShieldCheck, Video} from "lucide-react"
import {can,formatDate,summarize,today,type Message,type Supplier,type Order} from "../../../packages/domain"
import {Correction,Evidence,Quote,Review} from "./detail"
import {Avatar,Empty,Intro,Status,number,orderHref,shortStamp,useDesk,useFilters} from "./ui"
import "./other.css"

function OpenOrder({o}:{o:Order}){
 return <Link className="pl-link" href={orderHref(o)}>{o.id} <ArrowRight/></Link>
}
export function Approvals(){
 const {data}=useDesk()
 const {params,update}=useFilters()
 const filter=params.get("type")||"all"
 const pending=data.orders.filter(o=>["review","clarify"].includes(o.status))
 const list=pending.filter(o=>filter==="all"||o.status===filter)
 const current=list.find(o=>o.id===params.get("id"))||list[0]
 return <>
 <Intro title="Approvals" sub={pending.length+" decisions awaiting buyer review"}/>
 <div className="pl-duo">
  <section className="pl-panel pl-select-list">
  <div className="pl-toolbar"><select aria-label="Decision type" value={filter} onChange={e=>update({type:e.target.value,id:null})}><option value="all">All decisions</option><option value="review">Commitments</option><option value="clarify">Follow-ups</option></select></div>
  {current&&<div className="pl-choice-picker"><select aria-label="Choose decision" value={current.id} onChange={e=>update({id:e.target.value})}>{list.map(o=><option key={o.id} value={o.id}>{o.supplier} · {o.id}</option>)}</select></div>}
  <div className="pl-choices">{list.map(o=><button key={o.id} aria-pressed={current===o} onClick={()=>update({id:o.id})}><b>{o.supplier}</b><small>{o.id} · {o.status==="review"?"Commitment":"Follow-up"}</small></button>)}</div>
  {!list.length&&<Empty title="No decisions pending"/>}
  </section>
  {current&&<div key={current.id} className="pl-stack">
   <div className="pl-between"><h2>{current.supplier}</h2><OpenOrder o={current}/></div>
   <Evidence order={current}/>
   <Review order={current}/>
  </div>}
 </div></>
}
function Match({message:m}:{message:Message}){
 const {apply,data,allowed,pending}=useDesk()
 const [id,select]=useState("")
 const verified=data.suppliers.filter(s=>s.verified&&s.email.toLowerCase()===m.from.toLowerCase()).map(s=>s.name)
 const matching=data.orders.filter(o=>verified.includes(o.supplier)&&o.status!=="closed")
 return <section className="pl-card">
  <div className="pl-between"><b>{m.from}</b><small>{shortStamp(m.at)} IST</small></div>
  <Quote message={m}/>
  {!matching.length?<p>No open order matches a verified contact for this sender.</p>:<>
   <label>Confirmed order link<select value={id} onChange={e=>select(e.target.value)}><option value="">Choose an order…</option>{matching.map(o=><option key={o.id} value={o.id}>{o.id} · {o.supplier} · {o.item}</option>)}</select></label>
   <div className="pl-buttons"><button disabled={!allowed||pending||!id||!can(data.role,"link")} className="pl-btn primary" onClick={()=>apply({type:"link",id,messageId:m.id},"Reply linked")}><Link2/>Link reply</button></div>
  </>}
 </section>
}
function Attachments({o,message:m}:{o:Order;message:Message}){
 const {data,allowed,changeSession,pending}=useDesk()
 const [status,report]=useState("")
 const items=(data.attachments||[]).filter(a=>a.orderId===o.id&&a.messageId===m.id)
 const canUpload=allowed&&["admin","buyer","demo"].includes(data.role)
 if(!items.length&&!canUpload)return null
 return <div className="pl-attachments">
 {items.map(a=><a key={a.id} className="pl-link" href={"/api/attachments/"+encodeURIComponent(a.id)} download={a.name}><Download/> {a.name} · {a.size} B</a>)}
 {canUpload&&<details><summary><Paperclip/> Attach document</summary>
 <small>Plain text only, up to 64 KB. Attachments are stored as notes and excluded from extraction.</small>
 <input type="file" aria-label={"Attach text to "+m.id} accept=".txt,text/plain" disabled={pending} onChange={async e=>{
   const input=e.currentTarget
   const f=input.files?.[0]
   report("")
   if(!f)return
   input.value=""
   if(!f.name.toLowerCase().endsWith(".txt")||f.size>65536||!f.size){report("Choose a non-empty .txt file up to 64 KB.");return}
   try{
    const text=new TextDecoder("utf-8",{fatal:true}).decode(await f.arrayBuffer())
    const ok=await changeSession("attachments",{version:data.version,orderId:o.id,messageId:m.id,name:f.name,text})
    if(ok)input.closest("details")?.removeAttribute("open")
    else report("File could not be saved. Check the workspace error.")
   }catch{report("The file must contain UTF-8 text.")}
 }}/>
 {status&&<p className="pl-error-text" role="alert">{status}</p>}
 </details>}
 </div>
}
export function Messages(){
 const {data,allowed}=useDesk()
 const {params,update}=useFilters()
 const [edit,show]=useState(false)
 const channel=params.get("channel")||"all"
 const threads=data.orders.filter(o=>channel==="all"?o.messages.length>0:channel==="draft"?!!o.draft:channel==="document"?data.attachments?.some(a=>a.orderId===o.id):o.messages.some(m=>m.channel===channel)).sort((a,b)=>(b.messages.at(-1)?.at||"").localeCompare(a.messages.at(-1)?.at||""))
 const current=threads.find(o=>o.id===params.get("id"))||threads[0]
 const icons={email:Mail,voice:Phone,meeting:Video,document:FileText}
 const tabs=[["all","Threads"],["unlinked","Unmatched"],["voice","Calls"],["meeting","Meetings"],["document","Documents"],["draft","Drafts"]]
 return <>
 <Intro title="Inbox" sub="Review incoming evidence and link replies to verified orders."/>
 <div className="pl-tabs pl-inbox-tabs">{tabs.map(([key,label])=><button key={key} aria-pressed={channel===key} onClick={()=>update({channel:key,id:null})}>{label}{key==="unlinked"&&<span>{data.unmatched.length}</span>}</button>)}</div>
 {channel==="unlinked"?<div className="pl-stack">{data.unmatched.map(m=><Match key={m.id} message={m}/>)}{!data.unmatched.length&&<Empty title="All messages matched"/>}</div>:!current?<section className="pl-panel"><Empty title="No messages in this view"><button className="pl-link" onClick={()=>update({channel:"all"})}>View all threads</button></Empty></section>:
 <div className="pl-duo">
  <section className="pl-panel pl-select-list">
  <div className="pl-choice-picker"><select aria-label="Choose conversation" value={current.id} onChange={e=>update({id:e.target.value})}>{threads.map(o=><option key={o.id} value={o.id}>{o.supplier} · {o.id}</option>)}</select></div>
  <div className="pl-choices">{threads.map(o=><button key={o.id} aria-pressed={current===o} onClick={()=>update({id:o.id})}><b>{o.supplier}</b><small>{o.id} · {o.messages.length} messages</small><p>{channel==="draft"?o.draft:o.messages.at(-1)?.text}</p></button>)}</div></section>
  <section className="pl-card">
   <div className="pl-between"><h2>{current.supplier}</h2><OpenOrder o={current}/></div>
   {current.draft&&<div className="pl-letter"><b>Proposed follow-up</b><p>{current.draft}</p><Link className="pl-link" href={orderHref(current)}>Review order <ArrowRight/></Link></div>}
   {current.messages.filter(m=>["all","draft"].includes(channel)||m.channel===channel||(channel==="document"&&data.attachments?.some(a=>a.orderId===current.id&&a.messageId===m.id))).slice().reverse().map(m=>{
    const Icon=icons[m.channel]
    return <div className="pl-letter" key={m.id}><div className="pl-line"><Icon/><span><b>{m.from}</b><small>{m.direction} · {shortStamp(m.at)} IST</small></span></div><Quote message={m}/><Attachments o={current} message={m}/></div>
   })}
   {current.status!=="closed"&&!!current.messages.some(m=>m.direction==="inbound")&&can(data.role,"correct")&&<button className="pl-btn" disabled={!allowed} onClick={()=>show(true)}>Correct extraction</button>}
   {edit&&<Correction order={current} close={()=>show(false)}/>}
  </section>
 </div>}
 </>
}
function Contact({s}:{s:Supplier}){
 const {data,allowed,pending,apply}=useDesk()
 const [consent,voice]=useState(s.voiceConsent)
 const [optOut,block]=useState(s.optedOut)
 const editable=can(data.role,"contact")&&allowed
 const orders=data.orders.filter(o=>o.supplier===s.name)
 const late=orders.filter(o=>o.deadline&&o.deadline<today(data.now)&&o.status!=="closed")
 const changed=consent!==s.voiceConsent||optOut!==s.optedOut
 return <div className="pl-stack">
  <section className="pl-card"><div className="pl-between"><h2>{s.name}</h2><span className={"pl-pill "+(s.verified?"good":"warn")}>{s.verified?"Verified":"Unverified"}</span></div>
  <div className="pl-line"><Avatar name={s.contact||s.name}/><span><b>{s.contact||"No contact on file"}</b><p>{s.email||"Imported supplier"}</p></span></div>
  <div className="pl-terms"><div><small>City</small><b>{s.city}</b></div><div><small>Preferred</small><b>{s.preferred}</b></div><div><small>Time zone</small><b>{s.timezone}</b></div><div><small>Quiet hours</small><b>{s.quietStart}:00 – {String(s.quietEnd).padStart(2,"0")}:00</b></div></div>
  <label className="pl-checkbox"><input type="checkbox" checked={consent} disabled={!editable||!s.verified} onChange={e=>voice(e.target.checked)}/>Supplier consents to calls</label>
  <label className="pl-checkbox"><input type="checkbox" checked={optOut} disabled={!editable||!s.verified} onChange={e=>block(e.target.checked)}/>Opt out of all communications</label>
  {editable&&changed&&<div className="pl-buttons"><button disabled={pending} className="pl-btn primary" onClick={()=>apply({type:"contact",name:s.name,voiceConsent:consent,optedOut:optOut},"Preferences saved")}><Check/>Save preferences</button></div>}
  </section>
  <section className="pl-card"><div className="pl-between"><h2>Related orders</h2><span className={"pl-pill "+(late.length?"warn":"good")}>{late.length} overdue {late.length===1?"action":"actions"}</span></div>
  {orders.map(o=><div className="pl-supplier-order" key={o.id}><div className="pl-between"><OpenOrder o={o}/><Status order={o}/></div><b>{o.item} · {number(o.quantity)} units</b>
    <p>{summarize(o).promised} promised by {formatDate(o.needBy)} · {o.received} received</p>
    {!!o.splits.length&&<div>{o.splits.map(split=><small key={split.id}>{split.quantity} on {formatDate(split.date)} · {split.accepted?"Accepted":split.certainty==="confirmed"?"Proposal":"Tentative"}</small>)}</div>}
    {o.deadline&&<small><Clock3/> {o.nextAction} by {formatDate(o.deadline)}</small>}
  </div>)}</section>
 </div>
}
export function Suppliers(){
 const {data}=useDesk()
 const {params,update}=useFilters()
 const q=params.get("q")||""
 const list=data.suppliers.filter(s=>[s.name,s.email,s.city,s.contact].join(" ").toLowerCase().includes(q.toLowerCase().trim()))
 const current=list.find(s=>s.name===params.get("name"))||list[0]
 return <>
 <Intro title="Suppliers" sub="Verified contacts, communication preferences and delivery history."/>
 <div className="pl-duo">
  <section className="pl-panel pl-select-list">
  <div className="pl-toolbar"><label className="pl-filter"><Search/><input value={q} placeholder="Search suppliers" aria-label="Search suppliers" onChange={e=>update({q:e.target.value,name:null})}/></label></div>
  {current&&<div className="pl-choice-picker"><select aria-label="Choose supplier" value={current.name} onChange={e=>update({name:e.target.value})}>{list.map(s=><option key={s.name} value={s.name}>{s.name} · {s.city}</option>)}</select></div>}
  <div className="pl-choices">{list.map(s=><button key={s.name} aria-pressed={s===current} onClick={()=>update({name:s.name})}><b>{s.name}</b><small>{s.city} · {s.optedOut?"Opted out":s.verified?s.contact:"Unverified"}</small></button>)}</div>
  {!current&&<Empty title="No matching suppliers"/>}
  </section>
  {current&&<Contact key={current.name+current.voiceConsent+current.optedOut} s={current}/>}
 </div>
 </>
}
export function Activity(){
 const {data,refresh,pending,allowed,changeSession}=useDesk()
 const {params,update}=useFilters()
 const q=params.get("q")||""
 const outcome=params.get("outcome")||"all"
 const list=data.events.filter(e=>(outcome==="all"||e.outcome===outcome)&&Object.values(e).join(" ").toLowerCase().includes(q.toLowerCase().trim()))
 const jobs=data.jobs||[]
 return <>
 <Intro title="Activity" sub="Audit history for this workspace. All times are in IST."><button className="pl-btn" disabled={pending} onClick={refresh}><RefreshCw/>Refresh</button></Intro>
 <div className="pl-stack">
 {!!jobs.length&&<section className="pl-card"><h2>Outbound jobs · {data.integrationMode.email}</h2>
 {jobs.map(j=><div key={j.id} className="pl-between"><span><code>{j.id}</code><p>{j.detail}</p><small>{j.attempts} attempts</small></span><div className="pl-buttons"><span className={"pl-pill "+(j.status==="sent"?"good":"warn")}>{j.status}</span>{j.status==="failed"&&allowed&&["admin","demo"].includes(data.role)&&<button className="pl-btn" disabled={pending} onClick={()=>changeSession("replay",{id:j.id,version:data.version})}>Replay</button>}</div></div>)}</section>}
 <section className="pl-panel">
 <div className="pl-toolbar"><label className="pl-filter"><Search/><input aria-label="Filter events" placeholder="Order, actor, evidence or run ID" value={q} onChange={e=>update({q:e.target.value})}/></label>
 <select value={outcome} aria-label="Event outcome" onChange={e=>update({outcome:e.target.value})}><option value="all">All outcomes</option><option value="success">Success</option><option value="failed">Failed</option><option value="skipped">Skipped</option></select></div>
 {list.map(e=><div className="pl-event" key={e.id}><div><small>{shortStamp(e.at)} IST</small><b>{e.actor}</b></div><div>
 <div className="pl-between"><b>{e.action}</b><span className={"pl-pill "+(e.outcome==="success"?"good":e.outcome==="failed"?"bad":"warn")}>{e.outcome}</span></div>
 <p>{e.detail}</p><div className="pl-buttons">{e.orderId&&<Link className="pl-link" href={"/app/orders/"+encodeURIComponent(e.orderId)}>{e.orderId}</Link>}<code>{e.runId}</code>{e.evidence&&<small>Evidence · {e.evidence}</small>}</div></div></div>)}
 {!list.length&&<Empty title="No events match this filter"><button className="pl-link" onClick={()=>update({q:null,outcome:null})}>Clear filters</button></Empty>}
 </section>
 </div></>
}

function SettingsForm(){
 const {data,allowed,apply,pending}=useDesk()
 const [settings,update]=useState(data.settings)
 const editable=allowed&&can(data.role,"settings")
 return <form className="pl-card" onSubmit={e=>{e.preventDefault();void apply({type:"settings",settings},"Settings saved")}}>
 <h2>Escalation policy</h2>
 <label>Assembly planning owner<input value={settings.escalationOwner} disabled={!editable} required maxLength={100} onChange={e=>update({...settings,escalationOwner:e.target.value})}/></label>
 <label>Maximum follow-ups per case<input type="number" min={1} max={5} value={settings.maxAttempts||""} required disabled={!editable} onChange={e=>update({...settings,maxAttempts:Number(e.target.value)})}/></label>
 <p>Escalate unresolved shortages to the owner when the limit or assembly deadline is reached.</p>
 <label>Retention policy in days<input type="number" min={1} max={3650} value={settings.retentionDays||""} required disabled={!editable} onChange={e=>update({...settings,retentionDays:Number(e.target.value)})}/></label>
 <small>Policy setting only. Demo expiration is managed separately.</small>
 {editable?<button className="pl-btn primary" disabled={pending||JSON.stringify(settings)===JSON.stringify(data.settings)}><Check/>Save settings</button>:<small>Only administrators can edit this policy.</small>}
 </form>
}
export function Preferences(){
 const {data,allowed,show}=useDesk()
 const mode=data.integrationMode
 const integrations=[["Extraction",mode.model],["Email",mode.email],["CSV import","Local"],["Voice","Simulated"],["Meeting proposals","Simulated"],["Live conferencing","Unconfigured"],["ERP","Simulated"]]
 return <>
 <Intro title="Settings" sub="Access, integrations and case management."/>
 <div className="pl-settings">
 <div className="pl-stack"><section className="pl-card"><h2><ShieldCheck/> Workspace access</h2><div className="pl-line"><Avatar name={data.actorName}/><span><b>{data.actorName}</b><p>Current role · {data.role}</p></span></div>
 <p>Buyers manage orders and receipts. Approvers review decisions and outreach. Administrators manage policy and access. Auditors can read records.</p>
 <button className="pl-btn" onClick={()=>show("switch")}>Switch workspace</button>
 </section>
 <SettingsForm key={JSON.stringify(data.settings)}/>
 </div>
 <div className="pl-stack"><section className="pl-card"><h2>Integrations</h2>{integrations.map(([name,status])=><div key={name} className="pl-between"><span>{name}</span><span className={"pl-pill "+(status==="Unconfigured"?"":"blue")}>{status}</span></div>)}
 {data.isDemo&&<small><CircleCheck/> No real supplier messages or ERP writes.</small>}</section>
 {data.isDemo&&<section className="pl-card"><h2>Demo controls</h2><p>Advance time to check pending replies, or return to the original sample data.</p><div className="pl-buttons"><button className="pl-btn" disabled={!allowed} onClick={()=>show("clock")}><Clock3/>Advance clock</button><button className="pl-btn" disabled={!allowed} onClick={()=>show("reset")}><RotateCcw/>Reset demo</button></div></section>}
 </div>
 </div></>
}
