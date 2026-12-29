"use client"
import Link from "next/link"
import {usePathname} from "next/navigation"
import {useEffect, useState, useRef, useCallback} from "react"
import {AlarmClockPlus, ArrowLeft, ArrowRight, Building2, CheckCheck, ChevronsUpDown, CircleCheck, Clock3, FileText, History, Inbox, LayoutDashboard, Menu, RotateCcw, Search, Settings, ShieldCheck, Users, X, WifiOff} from "lucide-react"
import {Brand} from "../components/Brand"
import {Avatar, Dialog, Empty, ErrorNote, WorkspaceContext, longDate, orderHref, shortTime, toast, type Desk, type Session} from "./ui"
import Today from "./today"
import Orders, {Import} from "./orders"
import Detail from "./detail"
import {Approvals, Messages, Activity, Suppliers, Preferences} from "./other"
import "./workspace.css"

const nav=[
 ["today","Today",LayoutDashboard],["orders","Orders",FileText],["inbox","Inbox",Inbox],["approvals","Approvals",CheckCheck],["suppliers","Suppliers",Users],["activity","Activity",History],["settings","Settings",Settings]
] as const
type Modal=Parameters<Desk["show"]>[0]|""
export default function Workspace(){
 const path=usePathname()
 const [,,area="today",orderId]=path.split("/")
 const [data,setData]=useState<Session>()
 const [busy,setBusy]=useState(false)
 const [loading,setLoading]=useState(true)
 const [offline,setOffline]=useState(false)
 const [msg,setMsg]=useState("")
 const [success,tell]=useState("")
 const [modal,show]=useState<Modal>("")
 const [open,toggle]=useState(false)
 const [term,search]=useState("")
 const [days,setDays]=useState(1)
 const [token,setToken]=useState("")
 const lock=useRef(false)
 const workspaceId=useRef("")
 const timer=useRef<ReturnType<typeof setTimeout>|undefined>(undefined)
 const notify=useCallback((s:string,error=false)=>{
   clearTimeout(timer.current)
   if(error){setMsg(s);tell("")}else{tell(s);setMsg("");timer.current=setTimeout(()=>tell(""),3200)}
 },[])
 const request=useCallback(async(type:string,body?:object)=>{
   if(lock.current)return false
   lock.current=true
   setBusy(true)
   setMsg("")
   try{
     const res=await fetch("/api/"+type,{method:type==="state"?"GET":"POST",cache:"no-store",headers:{"Content-Type":"application/json",...(type!=="state"&&type!=="login"?{"x-workspace-id":workspaceId.current}:{})},body:type==="state"?undefined:JSON.stringify(body||{}),signal:AbortSignal.timeout(15000)})
     const incoming=await res.json().catch(()=>({error:"The workspace API is unavailable. Check the local server and try again."}))
     if(!res.ok||!incoming.orders)throw new Error((incoming.error||"Could not load the workspace.")+(res.status===409?" Reload the latest version before proceeding.":""))
     workspaceId.current=incoming.workspaceId
     setData(incoming)
     return true
   }catch(err){
     notify(err instanceof TypeError?"Connection interrupted. Reconnect and reload to check the latest changes.":(err as Error).message,true)
     return false
   }finally{setLoading(false);setBusy(false);lock.current=false}
 },[notify])
 const refresh=useCallback(()=>{void request("state")},[request])
 useEffect(()=>{
   refresh()
   const online=()=>setOffline(!navigator.onLine)
   const key=(e:KeyboardEvent)=>{
     if(e.key==="Escape")toggle(false)
     if((e.ctrlKey||e.metaKey)&&e.key==="k"&&!document.querySelector("dialog[open]")){e.preventDefault();search("");show("search")}
   }
   online()
   window.addEventListener("offline",online)
   window.addEventListener("online",online)
   window.addEventListener("keydown",key)
   return ()=>{clearTimeout(timer.current);window.removeEventListener("offline",online);window.removeEventListener("online",online);window.removeEventListener("keydown",key)}
 },[refresh])
 useEffect(()=>{
   toggle(false)
   show(new URLSearchParams(window.location.search).has("signin")?"signin":"")
   setToken("")
   setMsg("")
 },[path])
 const dismiss=()=>{
   show("");setToken("");setMsg("")
   const url=new URL(location.href)
   if(url.searchParams.has("signin")){url.searchParams.delete("signin");history.replaceState(history.state,"",url)}
 }
 if(!data)return <main className="pl pl-load"><Brand/>{loading?<div role="status">Loading workspace…</div>:<><ErrorNote>{msg}</ErrorNote><button className="pl-btn primary" onClick={refresh}>Try again</button></>}<Link href="/">Back to overview</Link></main>
 const apply:Desk["apply"]=async(command,done)=>{
   const ok=await request("command",{command,version:data.version})
   if(ok)notify(done)
   return ok
 }
 const changeSession:Desk["changeSession"]=async(action,body)=>{
  const ok=await request(action,body)
  if(ok){dismiss();notify(action==="reset"?"Demo reset to 14 September":action==="attachments"?"Document added":action==="replay"?"Job queued for replay":"Workspace updated")}
  return ok
 }
 if(!data.isDemo&&new URLSearchParams(window.location.search).has("demo")){
  return <main className="pl pl-load"><Brand/>
   <h1>Open the sandbox?</h1>
   <p>You’re signed in to a private workspace. Sign out to use the simulated orders.</p>
   {msg&&<ErrorNote>{msg}</ErrorNote>}
   <button className="pl-btn primary" disabled={busy} onClick={()=>changeSession("logout")}>Sign out and open demo</button>
   <Link href="/">Back to overview</Link>
  </main>
 }
 const allowed=data.role!=="auditor"&&!offline
 const demo=data.isDemo
 const queue=data.orders.filter(o=>["review","clarify"].includes(o.status))
 const matches=data.orders.filter(o=>[o.id,o.supplier,o.item].join(" ").toLowerCase().includes(term.trim().toLowerCase()))
 const detail=data.orders.find(o=>encodeURIComponent(o.id)===orderId)
 const apiError=msg&&<div className="pl-note error" role="alert">{msg}<button onClick={()=>{dismiss();refresh()}}>Reload</button><button aria-label="Dismiss error" onClick={()=>setMsg("")}><X/></button></div>
 const content=area==="today"?<Today/>:area==="orders"?orderId?(detail?<Detail key={detail.id} order={detail}/>:<Empty title="Order not found"><Link href="/app/orders">View orders</Link></Empty>):<Orders/>:area==="inbox"?<Messages/>:area==="approvals"?<Approvals/>:area==="suppliers"?<Suppliers/>:area==="activity"?<Activity/>:area==="settings"?<Preferences/>:<Empty title="Page not found"><Link href="/app/today">Return to Today</Link></Empty>
 return <WorkspaceContext.Provider value={{data,error:msg,pending:busy,allowed,apply,changeSession,refresh,show,notify}}>
 <div className="pl">
 <a href="#pl-main" className="pl-skip">Skip navigation</a>
 {open&&<button className="pl-scrim" aria-label="Close navigation" onClick={()=>toggle(false)}/>}
 <aside className={"pl-rail"+(open?" open":"")}>
  <div className="pl-brand"><Link aria-label="Back to overview" href="/"><Brand/></Link><button className="pl-icon pl-menu" aria-label="Close navigation" onClick={()=>toggle(false)}><X/></button></div>
  <button className="pl-switch" onClick={()=>{toggle(false);show("switch")}}><span className="pl-square"><Building2/></span><span>{demo?"Demo workspace":"Procurement"}<small>{data.role==="auditor"?"Read-only auditor":demo?"Local simulation":data.role}</small></span><ChevronsUpDown/></button>
  <nav aria-label="Workspace">
  {nav.map(([key,label,Icon])=><Link onClick={()=>toggle(false)} key={key} aria-current={area===key?"page":undefined} href={"/app/"+key}><Icon/>{label}{key==="approvals"&&!!queue.length&&<span>{queue.length}</span>}{key==="inbox"&&!!data.unmatched.length&&<span>{data.unmatched.length}</span>}</Link>)}
  </nav>
  <Link className="pl-return" href="/"><ArrowLeft/>Back to overview</Link>
  <button className="pl-person" onClick={()=>{show("switch");toggle(false)}}><Avatar name={data.actorName}/><span>{data.actorName}<small>{data.role==="demo"?"Demo buyer":data.role}</small></span></button>
 </aside>
 <div className="pl-stage">
 <header className="pl-top">
  <button className="pl-icon pl-menu" aria-label="Open navigation" aria-expanded={open} onClick={()=>toggle(true)}><Menu/></button>
  <Link className="pl-mobile-title" href="/" aria-label="Back to overview"><Brand/></Link>
  <button className="pl-find" aria-label="Search orders and suppliers" onClick={()=>{search("");show("search")}}><Search/><span>Search orders and suppliers</span><kbd>Ctrl K</kbd></button>
  <div className="pl-buttons">
  {demo&&<><span className="pl-demo"><i/>Demo</span><button className="pl-clock" title="Advance demo clock" aria-label="Advance demo clock" onClick={()=>show("clock")}><Clock3/><span>{longDate(data.now).replace("September","Sep")} · {shortTime(data.now)} IST</span></button>
  <button className="pl-reset" disabled={!allowed||busy} aria-label="Reset demo" onClick={()=>show("reset")}><RotateCcw/><span>Reset</span></button></>}
  {!demo&&<button className="pl-btn" onClick={()=>show("switch")}>Switch workspace</button>}
  </div>
 </header>
 <main id="pl-main" key={data.workspaceId+data.role} className="pl-main" tabIndex={-1}>
 {offline&&<div className="pl-note error"><WifiOff/>You’re offline. Reconnect and reload before making changes.</div>}
 {data.role==="auditor"&&<div className="pl-note"><ShieldCheck/>Auditor view is read-only. <button onClick={()=>show("switch")}>Switch role</button></div>}
 {!modal&&apiError}
 {content}
 </main></div>
 {success&&toast(success)}
 {modal==="import"&&<Import close={dismiss} error={apiError}/>}
 {modal&&modal!=="import"&&<Dialog close={dismiss} title={{reset:"Reset demo?",search:"Search workspace",clock:"Demo clock",switch:"Switch workspace",signin:"Sign in to a workspace"}[modal]}>
 {apiError}
 {modal==="search"&&<><input data-focus aria-label="Order, supplier or item" placeholder="Order, supplier or item…" value={term} onChange={e=>search(e.target.value)}/><div className="pl-search-items">
 {matches.slice(0,20).map(o=><Link key={o.id} href={orderHref(o)} onClick={dismiss}><FileText/><span><strong>{o.id} · {o.supplier}</strong><small>{o.item}</small></span><ArrowRight/></Link>)}
 {!matches.length&&<Empty title="No matching orders"/>}</div></>}
 {modal==="reset"&&<><p>This clears changes in your demo session, including imports, messages and receipts. Your starting orders will return.</p><div className="pl-buttons end"><button className="pl-btn" onClick={dismiss}>Cancel</button><button className="pl-btn danger" disabled={busy||!allowed} onClick={()=>changeSession("reset")}>Reset demo</button></div></>}
 {modal==="clock"&&<><p>{longDate(data.now)} · {shortTime(data.now)} IST</p><p>Move the demo forward to check reminders and escalation deadlines. This affects all orders in your session.</p><label>Advance by<select value={days} onChange={e=>setDays(+e.target.value)}>{[1,2,3,7].map(n=><option key={n} value={n}>{n} day{n===1?"":"s"}</option>)}</select></label><button className="pl-btn primary" disabled={busy||!allowed} onClick={async()=>{if(await apply({type:"advance",days},"Clock advanced"))dismiss()}}><AlarmClockPlus/>Advance clock</button></>}
 {modal==="switch"&&<><p>Signed in as {data.actorName} · {data.role}</p>{demo?<><button className="pl-btn" disabled={busy} onClick={()=>changeSession("role",{role:data.role==="auditor"?"demo":"auditor"})}><ShieldCheck/>{data.role==="auditor"?"Return to demo buyer":"View as read-only auditor"}</button><button className="pl-btn primary" onClick={()=>show("signin")}>Sign in to another workspace <ArrowRight/></button></>:<button className="pl-btn" disabled={busy} onClick={()=>changeSession("logout")}><ArrowLeft/>Sign out and open demo</button>}</>}
 {modal==="signin"&&<form className="pl-stack" onSubmit={e=>{e.preventDefault();void changeSession("login",{token})}}><p>Enter the access token provided by your workspace administrator. Local sign-in requires a configured account.</p><label>Access token<input type="password" autoComplete="current-password" data-focus required value={token} onChange={e=>setToken(e.target.value)}/></label><button className="pl-btn primary" disabled={busy||!token.trim()}><CircleCheck/>Sign in</button><button type="button" className="pl-btn" onClick={()=>demo?dismiss():changeSession("logout")}>Continue to demo</button></form>}
 </Dialog>}
 </div></WorkspaceContext.Provider>
}
