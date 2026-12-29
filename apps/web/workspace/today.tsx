import Link from "next/link"
import {ArrowRight, ArrowUpRight, ArrowUpFromLine, Clock3, PackageOpen, ListChecks, TriangleAlert, Radio, ArrowDownWideNarrow} from "lucide-react"
import {useEffect, useState} from "react"
import {motion,useReducedMotion} from "framer-motion"
import {can, formatDate, priority, summarize, today, type Order} from "../../../packages/domain"
import {Avatar,Count,Empty,Intro,Status,longDate, number,orderHref,shortTime,useDesk,useFilters} from "./ui"
import "./today.css"

function Coverage({orders}:{orders:Order[]}){
 const booked=orders.reduce((n,o)=>n+summarize(o).promised,0)
 const atRisk=orders.reduce((n,o)=>n+summarize(o).shortfall,0)
 const receipts=orders.reduce((n,o)=>n+o.received,0)
 const total=booked+atRisk+receipts
 const segments:[string,number,string][]=[["Received",receipts,"#14967d"],["Promised on time",booked,"#367de4"],["At risk",atRisk,"#e9a039"]]
 const reduce=useReducedMotion()
 return <section className="pl-card">
  <h2>Delivery coverage</h2>
  <div className="pl-ring">
   <svg viewBox="0 0 120 120" aria-hidden>
    {segments.map(([name,n,color],i)=>{
     const start=segments.slice(0,i).reduce((v,[,count])=>v+count,0)
     const arc=Math.max(0,100*n/(total||1)-(n===total?0:0.75))
     return <motion.circle key={name} cx="60" cy="60" r="52" stroke={color} strokeWidth="12" fill="none" pathLength={100} strokeDashoffset={-100*start/(total||1)} initial={reduce?false:{strokeDasharray:"0 100"}} animate={{strokeDasharray:arc+" 100"}} transition={{duration:.68,delay:i*.06}}/>
    })}
   </svg>
   <div><b><Count value={total}/></b><small>Total units</small></div>
  </div>
  <div className="pl-legend">{segments.map(([name,n,color])=><div key={name}><i style={{backgroundColor:color}}/>{name}<b>{number(n)}</b></div>)}</div>
 </section>
}
function Feed(){
 const {data,refresh,pending}=useDesk()
 const [playing,play]=useState(true)
 const [n,show]=useState(0)
 const reduced=useReducedMotion()
 useEffect(()=>{
   if(!playing)return
   const timer=setInterval(()=>{
     if(document.visibilityState==="visible"&&navigator.onLine&&!document.querySelector("dialog[open]"))refresh()
   },30000)
   return ()=>clearInterval(timer)
 },[refresh,playing])
 useEffect(()=>show(0),[data.events[0]?.id])
 useEffect(()=>{
   if(!playing||reduced)return
   const timer=setInterval(()=>{if(document.visibilityState==="visible")show(i=>i+1)},5200)
   return ()=>clearInterval(timer)
 },[playing,reduced])
 const recent=data.events.slice(0,5)
 if(!recent.length)return null
 const e=recent[n%recent.length]
 return <section className="pl-card">
  <div className="pl-between"><h2>Agent activity</h2><Radio className="pl-radio"/></div>
  <motion.div initial={reduced?false:{opacity:.2,y:3}} animate={{opacity:1,y:0}} key={e.id} className="pl-log-entry">
   <div className="pl-between"><span>{e.actor}</span><small>{shortTime(e.at)} IST</small></div>
   <b>{e.action}</b><p>{e.detail}</p>
   <Link className="pl-link" href={"/app/activity?q="+encodeURIComponent(e.runId)}>{e.orderId} <ArrowUpRight/></Link>
  </motion.div>
  <div className="pl-between">
   <small>{data.isDemo?"Simulation":"Recent events"} · {n%recent.length+1}/{recent.length}</small>
   {!reduced?<button className="pl-link" onClick={()=>play(!playing)}>{playing?"Pause":"Resume"}</button>:<button className="pl-link" disabled={pending} onClick={refresh}>Refresh</button>}
  </div>
 </section>
}
function QueueItem({order:o}:{order:Order}){
 const {data}=useDesk()
 const {shortfall,tentative}=summarize(o)
 const day=today(data.now)
 const deadline=o.deadline===day?"Today":o.deadline?formatDate(o.deadline):"No deadline"
 return <Link className="pl-queue-item" href={orderHref(o)} onClick={()=>sessionStorage.setItem("queue-position",window.scrollY.toString())}>
  <div className="pl-queue-order"><div className="pl-line"><b>{o.supplier}</b><span className="pl-id">{o.id}</span></div>
  <p>{o.reason}</p>
  <div className="pl-line pl-owner"><Avatar name={o.owner}/>{o.owner}<span className="pl-vline"/><Clock3/>{deadline}</div></div>
  <div className="pl-queue-action"><Status order={o}/>
  <span>{number(shortfall)} at risk{tentative>0?" · "+tentative+" tentative":""}</span>
  <span className="pl-link">{o.nextAction} <ArrowRight/></span></div>
 </Link>
}
export default function Today(){
 const {data,show,allowed}=useDesk()
 const {params,update}=useFilters()
 const day=today(data.now)
 const filter=params.get("view")||"all"
 const sort=params.get("sort")||"priority"
 const active=data.orders.filter(o=>o.status!=="closed")
 const overdue=active.filter(o=>o.due<day)
 const reviews=active.filter(o=>["clarify","review"].includes(o.status))
 const risk=active.filter(o=>summarize(o).shortfall>0)
 const units=risk.reduce((sum,o)=>sum+summarize(o).shortfall,0)
 const buckets=[["all","All open",active],["review","Needs action",reviews],["risk","At risk",risk],["overdue","Overdue",overdue]] as const
 const shown=[...(buckets.find(([v])=>v===filter)?.[2]||active)]
 shown.sort((a,b)=>sort==="deadline"?(a.deadline||"9999").localeCompare(b.deadline||"9999"):sort==="units"?summarize(b).shortfall-summarize(a).shortfall:priority(b,data.now)-priority(a,data.now))
 useEffect(()=>{
   const y=sessionStorage.getItem("queue-position")
   if(y){requestAnimationFrame(()=>window.scrollTo(0,+y));sessionStorage.removeItem("queue-position")}
 },[])
 const stats=[
  ["Open orders",active.length,PackageOpen,"all",overdue.length+" overdue"],
  ["Pending approvals",reviews.length,ListChecks,"review",reviews.filter(o=>o.deadline&&o.deadline<=day).length+" due by today"],
  ["Units at risk",units,TriangleAlert,"risk","Across "+risk.length+" orders"]
 ] as const
 return <>
 <Intro title="Today" sub={new Date(data.now).toLocaleDateString("en-GB",{timeZone:"Asia/Kolkata",weekday:"long"})+", "+longDate(data.now)}>
 {data.isDemo&&<button className="pl-btn" disabled={!allowed} onClick={()=>show("clock")}><Clock3/>Advance clock</button>}
 {can(data.role,"import")&&<button className="pl-btn primary" disabled={!allowed} onClick={()=>show("import")}><ArrowUpFromLine/>Import orders</button>}
 </Intro>
 <div className="pl-metrics">{stats.map(([label,n,Icon,view,foot])=><button className={"pl-stat pl-panel "+view} onClick={()=>update({view})} key={label}>
  <span>{label}</span><span className="pl-square"><Icon/></span>
  <b><Count value={n}/></b><small>{foot}</small></button>)}</div>
 <div className="pl-dashboard">
 <section className="pl-panel pl-queue">
  <div className="pl-queue-head">
  <div className="pl-between"><h2>Work queue</h2><label className="pl-sort"><ArrowDownWideNarrow/><select aria-label="Sort work queue" value={sort} onChange={e=>update({sort:e.target.value})}><option value="priority">Priority</option><option value="deadline">Deadline</option><option value="units">Units at risk</option></select></label></div>
  <div className="pl-tabs">{buckets.map(([view,title,orders])=><button key={view} aria-pressed={view===filter} onClick={()=>update({view})}>{title}<span>{orders.length}</span></button>)}</div></div>
  {shown.map(o=><QueueItem key={o.id} order={o}/>)}
  {!shown.length&&<Empty title="No open orders match this filter"><button className="pl-link" onClick={()=>update({view:"all"})}>View all open orders</button></Empty>}
 </section>
 <div className="pl-stack pl-insights"><Coverage orders={data.orders}/><Feed/></div>
 </div></>
}
