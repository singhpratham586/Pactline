import {createContext, useContext, useEffect, useId, useRef, useState, type ReactNode} from "react"
import { AlertCircle, Check, X, Inbox } from "lucide-react"
import { useReducedMotion } from "framer-motion"
import type {State, Order, Command} from "../../../packages/contracts"

export type Session=State & {attachments?:{id:string;orderId:string;messageId:string;name:string;size:number}[]; jobs?:{id:string;orderId:string;status:string;attempts:number;detail:string}[]; isDemo:boolean; role:"demo"|"admin"|"buyer"|"approver"|"auditor"; workspaceId:string; actorName:string; integrationMode:{email:string;voice:string;model:string}}
export interface Desk {
  data: Session
  error:string
  pending: boolean
  allowed: boolean
  apply: (command:Command, success:string)=>Promise<boolean>
  changeSession:(path:string,body?:object)=>Promise<boolean>
  refresh:()=>void
  notify:(message:string,error?:boolean)=>void
  show:(name:"clock"|"reset"|"import"|"switch"|"search"|"signin")=>void
}
export const WorkspaceContext=createContext<Desk|null>(null)
export function useDesk(){return useContext(WorkspaceContext)!}
export const number=(x:number)=>x.toLocaleString("en-US")
export const initials=(name:string)=>name.split(/\s+/).map(s=>s[0]).slice(0,2).join("").toUpperCase()
export const dayInIndia=(instant:string)=>new Date(+new Date(instant)+19800000).toISOString().slice(0,10)
export const longDate=(instant:string)=>new Date(instant).toLocaleDateString("en-GB",{timeZone:"Asia/Kolkata",day:"numeric",month:"long",year:"numeric"})
export const shortTime=(instant:string)=>new Date(instant).toLocaleTimeString("en-GB",{timeZone:"Asia/Kolkata",hour:"2-digit",minute:"2-digit"})
export const shortStamp=(instant:string)=>new Date(instant).toLocaleString("en-GB",{timeZone:"Asia/Kolkata",day:"numeric",month:"short",hour:"2-digit",minute:"2-digit"})
export function orderHref(order:Order,section?:string){return "/app/orders/"+encodeURIComponent(order.id)+(section?"#"+section:"")}

export function useFilters() {
 const [query,set]=useState("")
 useEffect(()=>{
   const sync=()=>set(window.location.search)
   sync()
   window.addEventListener("popstate",sync)
   return ()=>window.removeEventListener("popstate",sync)
 },[])
 function update(values:Record<string,string|null>){
   const url=new URL(window.location.href)
   for(const [key,value] of Object.entries(values)) {
     if(value)url.searchParams.set(key,value)
     else url.searchParams.delete(key)
   }
   window.history.replaceState(window.history.state,"",url)
   set(url.search)
 }
 return {params:new URLSearchParams(query),update}
}
export function Count({value}:{value:number}){
 const motionOff=useReducedMotion()
 const [display,set]=useState(value)
 useEffect(()=>{
  if(motionOff){set(value);return}
  let request=0
  const start=performance.now()
  const tick=(now:number)=>{
    const t=Math.max(0,Math.min((now-start)/460,1))
    set(Math.round(value*(1-(1-t)**3)))
    if(t<1)request=requestAnimationFrame(tick)
  }
  request=requestAnimationFrame(tick)
  return ()=>cancelAnimationFrame(request)
 },[value,motionOff])
 return <span aria-label={number(value)}><span aria-hidden>{number(display)}</span></span>
}
const statuses={review:"Needs review",clarify:"Approval due",waiting:"Awaiting reply",escalated:"Escalated",monitoring:"Monitoring",closed:"Closed",manual:"Manual review"}
export function Status({order:o}:{order:Order}){return <span className={"pl-status "+o.status}>{statuses[o.status]}</span>}
export function Avatar({name}:{name:string}){return <span className="pl-avatar" aria-hidden>{initials(name)}</span>}
export function Empty({title,children}:{title:string;children?:ReactNode}){return <div className="pl-empty"><Inbox size={24}/><strong>{title}</strong>{children}</div>}
export function ErrorNote({children}:{children:ReactNode}){return <div className="pl-note error" role="alert"><AlertCircle/>{children}</div>}
export function toast(message:string,error=false){return <div className={"pl-toast"+(error?" error":"")} role={error?"alert":"status"}>{error?<AlertCircle/>:<Check/>}{message}</div>}
export function Intro({title,sub,children}:{title:string;sub?:ReactNode;children?:ReactNode}){
 return <div className="pl-intro"><div><h1>{title}</h1>{sub&&<p>{sub}</p>}</div><div className="pl-buttons">{children}</div></div>
}
export function Dialog({title,close,children,wide=false}:{title:string;close:()=>void;children:ReactNode;wide?:boolean}){
 const ref=useRef<HTMLDialogElement>(null)
 const label=useId()
 useEffect(()=>{
  const node=ref.current!
  node.showModal()
  node.querySelector<HTMLElement>("[data-focus]")?.focus()
  const overflow=document.body.style.overflow
  document.body.style.overflow="hidden"
  return ()=>{node.close();document.body.style.overflow=overflow}
 },[])
 return <dialog ref={ref} aria-labelledby={label} className={"pl-dialog"+(wide?" wide":"")} onCancel={e=>{e.preventDefault();close()}} onClick={e=>{if(e.target===ref.current)close()}}>
 <div className="pl-dialog-body"><div className="pl-between"><h2 id={label}>{title}</h2><button type="button" className="pl-icon" aria-label="Close dialog" onClick={close}><X/></button></div>{children}</div>
 </dialog>
}
