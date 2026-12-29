import {useEffect, useMemo, useState} from "react"
import {ArrowRight, CalendarPlus, CheckCheck, Database, Download, Phone, PhoneOff, Play, Video} from "lucide-react"
import {addDays, can, formatDate, inWorkingHours, summarize, today, type Order, type Supplier} from "../../../packages/domain"
import {brand} from "../../../packages/ui/brand"
import {Dialog, ErrorNote, number, shortStamp, useDesk} from "./ui"
import "./channels.css"

function transcriptExample(o:Order) {
 const {remaining,accepted}=summarize(o)
 return "We will deliver "+(remaining-accepted||remaining)+" units on "+formatDate(o.needBy)+" "+o.needBy.slice(0,4)+"."
}
function Transcript({o,channel,close}:{o:Order;channel:"voice"|"meeting";close:()=>void}){
 const {apply,allowed,pending,error}=useDesk()
 const [text,write]=useState(transcriptExample(o))
 const [active,call]=useState(false)
 const [ready,review]=useState(channel==="meeting")
 const [seconds,tick]=useState(0)
 const finish=()=>{call(false);review(true)}
 useEffect(()=>{
   if(!active)return
   const t=setInterval(()=>tick(s=>s+1),1000)
   const auto=setTimeout(finish,8000)
   return ()=>{clearInterval(t);clearTimeout(auto)}
 },[active])
 return <Dialog title={channel==="voice"?"Simulated supplier call":"Meeting transcript"} close={close}>
 {error&&<ErrorNote>{error}</ErrorNote>}
 <small>{o.supplier} · {o.id} · Sandbox</small>
 {channel==="voice"&&<>
 <div className="pl-call">
  <div className={"pl-wave"+(active?" active":"")} aria-hidden>{Array.from({length:52},(_,i)=><i key={i} style={{animationDelay:-(Math.sin(i*5.9)+1)*.5+"s",animationDuration:.4+(i%5)*.08+"s",height:14+Math.abs(Math.sin(i*.24)*Math.sin(i*1.1))*86+"%"}}/>)}</div>
  <span>{active?"Simulated call · 00:0"+seconds:ready?"Call ended":"Ready to simulate"}</span>
 </div>
 <p>“Hello, this is {brand.name}, an AI assistant calling about order {o.id}. When can you confirm delivery? I can refer you to the buyer at any time.”</p>
 {!ready&&!active&&<><small>No call leaves the sandbox. No microphone or audio is used.</small><button className="pl-btn primary" onClick={()=>call(true)}><Phone/> Start simulated call</button></>}
 {active&&<><p>{seconds>=4?text:"Waiting for supplier…"}</p><button className="pl-btn danger" onClick={finish}><PhoneOff/>End call and review</button></>}
 </>}
 {ready&&<><label>Supplier transcript<textarea rows={4} value={text} onChange={e=>write(e.target.value)} maxLength={4000}/></label>
 <p>Check the simulated reply before sending it for extraction. Any delivery change still needs buyer review.</p>
 <button className="pl-btn primary" disabled={!allowed||pending||!text.trim()} onClick={async()=>{if(await apply({type:"transcript",id:o.id,text,channel},"Transcript added to the order"))close()}}><Play/>Extract delivery details</button></>}
 </Dialog>
}
const local=(t:string,zone:string)=>new Date(t).toLocaleString("en-GB",{timeZone:zone,day:"numeric",month:"short",hour:"2-digit",minute:"2-digit"})
function toIcs(o:Order,now:string){
 const stamp=(d:Date)=>d.toISOString().replace(/[-:]/g,"").split(".")[0]+"Z"
 const start=new Date(o.meeting!)
 const end=new Date(start.getTime()+30*60_000)
 const lines=["BEGIN:VCALENDAR","VERSION:2.0","PRODID:-//"+brand.name+"//Meeting proposal//EN","BEGIN:VEVENT","UID:"+o.id+"-"+stamp(start)+"@demo.invalid","DTSTAMP:"+stamp(new Date(now)),"DTSTART:"+stamp(start),"DTEND:"+stamp(end),"SUMMARY:Delivery review for "+o.id,"END:VEVENT","END:VCALENDAR",""]
 return "data:text/calendar;charset=utf-8,"+encodeURIComponent(lines.join("\r\n"))
}
function Meeting({o,s,close}:{o:Order;s:Supplier;close:()=>void}){
 const {data,allowed,apply,pending,error}=useDesk()
 const start=today(data.now,s.timezone)
 const [day,change]=useState(addDays(start,1))
 const [picked,choose]=useState("")
 const slots=useMemo(()=>{
   if(!day)return []
   const options:string[]=[]
   const base=Date.parse(day)
   const now=Date.parse(data.now)
   for(let n=-28;n<73;n++){
    const t=base+n*1800000
    if(t<=now||t>now+90*86400000)continue
    const iso=new Date(t).toISOString()
    if(today(iso,s.timezone)===day&&inWorkingHours(s,iso)&&iso!==o.meeting)options.push(iso)
   }
   return options
 },[day,s,data.now,o.meeting])
 const at=slots.includes(picked)?picked:slots[0]
 return <Dialog title="Propose a meeting" close={close}>
  {error&&<ErrorNote>{error}</ErrorNote>}
  <p>Delivery review for {o.id} · 30 min</p>
  <label>Supplier date · {s.timezone}<input type="date" value={day} min={start} max={addDays(start,90)} onChange={e=>change(e.target.value)}/></label>
  <label>Supplier time<select disabled={!at} value={at||""} onChange={e=>choose(e.target.value)}>{!at?<option value="">No slots available</option>:slots.map(t=><option value={t} key={t}>{local(t,s.timezone)}</option>)}</select></label>
  {at&&<div className="pl-letter"><b>{s.contact} · {s.email}</b><p>Delivery review for {o.id} at {at} · {s.timezone}</p><small>{shortStamp(at)} IST · Version {o.version}</small></div>}
  <small>Sandbox proposal only. No calendar invitations or video sessions will be created.</small>
  <button disabled={!allowed||pending||!at} className="pl-btn primary" onClick={async()=>{if(await apply({type:"meeting",at,id:o.id},"Meeting approved in sandbox"))close()}}><CalendarPlus/>Approve proposal</button>
 </Dialog>
}
export function Channels({order:o}:{order:Order}){
 const {data,pending,allowed}=useDesk()
 const s=data.suppliers.find(s=>s.name===o.supplier)
 const [modal,show]=useState<""|"voice"|"meeting"|"calendar">("")
 if(!s||o.status==="closed"||(!data.isDemo&&!can(data.role,"meeting")))return null
 const close=()=>show("")
 const verified=s.verified&&!s.optedOut
 const calls=o.messages.filter(m=>m.channel==="voice"&&today(m.at)===today(data.now)).length
 const blocked=!verified?"A verified contact without an opt-out is required.":!s.voiceConsent?"Supplier has not consented to calls.":!inWorkingHours(s,data.now)?"Outside supplier working hours.":calls>=data.settings.maxAttempts?"Daily call limit reached.":""
 return <section className="pl-card">
  <div className="pl-between"><h2>Other channels</h2><span className="pl-pill">Simulated</span></div>
  <div className="pl-buttons">
   {data.isDemo&&<button className="pl-btn" disabled={!allowed||pending||!!blocked} onClick={()=>show("voice")}><Phone/>Test call</button>}
   {can(data.role,"meeting")&&<button className="pl-btn" disabled={!allowed||pending||!verified} onClick={()=>show("calendar")}><Video/>Propose meeting</button>}
  </div>
  {blocked&&data.isDemo&&<small>{blocked}</small>}
  {o.meeting&&<>
   <p>{local(o.meeting,s.timezone)} · {s.timezone}</p>
   <div className="pl-buttons"><a className="pl-link" download={o.id+".ics"} href={toIcs(o,data.now)}><Download/> Calendar file</a>
   {data.isDemo&&<button className="pl-link" disabled={!allowed||!verified} onClick={()=>show("meeting")}>Add transcript</button>}</div>
  </>}
  {modal==="calendar"&&<Meeting o={o} s={s} close={close}/>}
  {(modal==="voice"||modal==="meeting")&&<Transcript o={o} channel={modal} close={close}/>}
 </section>
}
export function Erp({order:o}:{order:Order}){
 const {apply,data,allowed,pending}=useDesk()
 const [version,read]=useState(o.erpVersion)
 const conflict=version!==o.erpVersion
 const same=o.erpReceived===o.received
 return <section className="pl-card">
 <div className="pl-between"><h2><Database/> ERP receipts</h2><span className="pl-pill">Simulated</span></div>
 {same?<small><CheckCheck/> {number(o.received)} received · Synced at v{o.erpVersion}</small>:<>
 <p>Receipt update · ERP v{version}</p>
 <div className="pl-line">{number(o.erpReceived)} units <ArrowRight/> <b>{number(o.received)} units</b></div>
 {can(data.role,"erp")&&(conflict?<><ErrorNote>The ERP now has version {o.erpVersion}. Review the latest balance before applying changes.</ErrorNote><button className="pl-btn" onClick={()=>read(o.erpVersion)}>Reload ERP version</button></>:<>
 <button disabled={pending||!allowed} className="pl-btn" onClick={async()=>{if(await apply({type:"erp",version,id:o.id},"ERP receipt acknowledged"))read(version+1)}}>Approve simulated update</button>
 {data.isDemo&&<button className="pl-link" disabled={pending||!allowed} onClick={()=>apply({type:"erpConflict",id:o.id},"External update simulated")}>Simulate version conflict</button>}
 </>)}
 </>}
 </section>
}
