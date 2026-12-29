import Link from "next/link"
import {useMemo, useState, type ReactNode} from "react"
import Papa from "papaparse"
import {ArrowUpFromLine, ChevronLeft, ChevronRight, Download, Search, ArrowUpDown} from "lucide-react"
import {can,formatDate, summarize, type Order, type OrderInput} from "../../../packages/domain"
import {orderSchema} from "../../../packages/contracts/validate"
import {Dialog,Empty,ErrorNote,Intro,Status,number,orderHref,useDesk,useFilters} from "./ui"
import "./orders.css"

const fields=[
 ["id","Order ID",["po","ponumber","purchaseorder","order","orderid"]], ["supplier","Supplier",["vendor","suppliername"]],["item","Item",["description","itemname","product"]],
 ["quantity","Quantity",["qty","units"]],["due","Original due",["duedate","originaldue","originalduedate"]],["needBy","Need by",["needbydate","requireddate"]],["owner","Buyer",["buyer","assignedto"]]
] as const
const template="id,supplier,item,quantity,due,needBy,owner\r\nPO-10511,Alder Works,Drive shafts,80,2026-09-12,2026-09-20,Maya Rao\r\n"
function parseCSV(text:string){
 if(!text.trim())return {headers:[],rows:[],error:""}
 if(new TextEncoder().encode(text).length>1_000_000)return {headers:[],rows:[],error:"Use a CSV file smaller than 1 MB."}
 const result=Papa.parse<string[]>(text,{skipEmptyLines:"greedy",preview:502})
 const [headers=[],...rows]=result.data
 const error=result.errors[0]
 return {headers,rows,error:error?"CSV error near row "+((error.row??0)+1)+". "+error.message:headers.length>50?"Use a maximum of 50 columns.":rows.length>500?"Import a maximum of 500 rows.":!rows.length?"Add a header row and at least one order.":""}
}
function autoMap(headers:string[]){
 const normalized=headers.map(h=>h.trim().toLowerCase().replace(/[^a-z0-9]/g,""))
 return Object.fromEntries(fields.map(([key,,aliases])=>[key,normalized.findIndex(v=>v===key.toLowerCase()||aliases.some(a=>v===a))])) as Record<keyof OrderInput,number>
}
export function Import({close,error}:{close:()=>void;error:ReactNode}){
 const {apply,allowed,pending,data}=useDesk()
 const [csv,set]=useState("")
 const [problem,warn]=useState("")
 const [mapping,map]=useState(autoMap([]))
 const {headers,rows,error:parseError}=useMemo(()=>parseCSV(csv),[csv])
 const ready=!!headers.length&&fields.every(([key])=>mapping[key]>=0)&&new Set(Object.values(mapping)).size===fields.length
 const loaded=new Set(data.orders.map(o=>o.id.toUpperCase()))
 const valid:OrderInput[]=[]
 const preview=ready&&!parseError?rows.map((row,i)=>{
   const values=Object.fromEntries(fields.map(([key])=>[key,(row[mapping[key]]||"").trim()]))
   const check=orderSchema.safeParse({...values,quantity:/^\d+$/.test(values.quantity)?Number(values.quantity):NaN})
   let issue=""
   if(row.length!==headers.length)issue="Column count differs"
   else if(!check.success)issue=check.error.issues.map(e=>String(e.path[0])+": "+e.message).join(" · ")
   else if(loaded.has(values.id.toUpperCase()))issue="Duplicate · skipped"
   else{valid.push(check.data);loaded.add(values.id.toUpperCase())}
   return <tr key={i}><td>{i+2}</td><td>{values.id}</td><td>{values.supplier}<small>{values.item}</small></td><td>{values.quantity}</td><td>{values.due}<small>{values.needBy}</small></td><td>{values.owner}</td><td>{issue?<span className="pl-error-text">{issue}</span>:<span className="pl-pill good">Ready</span>}</td></tr>
 }):[]
 function fill(raw:string){set(raw);warn("");map(autoMap(parseCSV(raw).headers))}
 return <Dialog title="Import orders from CSV" close={close} wide>
 {error}
 <div className="pl-between"><small>Use YYYY-MM-DD dates. Up to 500 orders and 1 MB.</small><a className="pl-link" download="orders-template.csv" href={"data:text/csv;charset=utf-8,"+encodeURIComponent(template)}><Download/> Template</a></div>
 <input type="file" accept=".csv,text/csv" aria-label="Choose CSV file" onChange={async e=>{
   const f=e.target.files?.[0]
   if(!f)return
   if(f.size>1_000_000||!f.name.toLowerCase().endsWith(".csv")){fill("");warn("Choose a .csv file no larger than 1 MB.");return}
   try{fill(await f.text())}catch{fill("");warn("This file could not be read. Try another CSV.")}
 }}/>
 <details><summary>Paste CSV data</summary><textarea aria-label="CSV data" placeholder={template} value={csv} onChange={e=>fill(e.target.value)}/></details>
 {(problem||parseError)&&<ErrorNote>{problem||parseError}</ErrorNote>}
 {headers.length>0&&!parseError&&<>
 <h3>Map columns</h3>
 <div className="pl-mapping">{fields.map(([key,label])=><label key={key}>{label}
 <select aria-label={label} value={mapping[key]} onChange={e=>map({...mapping,[key]:Number(e.target.value)})}><option value={-1}>Choose field</option>{headers.map((h,i)=><option key={i} value={i}>{h||"Column "+(i+1)}</option>)}</select>
 </label>)}</div>
 {!ready?<small>Choose a different column for each field.</small>:<>
 <div className="pl-between"><h3>Preview</h3><small>{valid.length} ready · {rows.length-valid.length} skipped</small></div>
 <div className="pl-preview" tabIndex={0}><table><thead><tr><th>Row</th><th>Order</th><th>Supplier</th><th>Qty</th><th>Due / need</th><th>Buyer</th><th>Result</th></tr></thead><tbody>{preview}</tbody></table></div>
 </>}</>}
 <div className="pl-buttons end"><button className="pl-btn" onClick={close}>Cancel</button><button className="pl-btn primary" disabled={!allowed||pending||!valid.length} onClick={async()=>{if(await apply({type:"import",rows:valid},valid.length+(valid.length===1?" order imported":" orders imported")))close()}}>Import {valid.length} valid {valid.length===1?"order":"orders"}</button></div>
 </Dialog>
}
const columns=[["id","Order"],["supplier","Supplier"],["due","Original due"],["delivery","Commitment"],["received","Received"],["risk","At risk"],["status","Status"]] as const
const sortValue=(o:Order,key:string)=>{
 if(key==="risk")return summarize(o).shortfall
 if(key==="delivery")return nextDelivery(o)?.date||"9999"
 return String(o[key as keyof Order]||"")
}
const nextDelivery=(o:Order)=>o.splits.filter(s=>s.accepted&&s.quantity>s.received).sort((a,b)=>a.date.localeCompare(b.date))[0]
export default function Orders(){
 const {data,allowed,show}=useDesk()
 const {params,update}=useFilters()
 const q=params.get("q")||""
 const scope=params.get("scope")||"all"
 const key=params.get("sort")||""
 const direction=params.get("dir")==="desc"?-1:1
 const rows=data.orders.filter(o=>[o.id,o.supplier,o.item,o.owner].join(" ").toLowerCase().includes(q.trim().toLowerCase())&&(scope==="all"||scope==="risk"&&summarize(o).shortfall>0||scope==="open"&&o.status!=="closed"||o.status===scope))
 if(key)rows.sort((a,b)=>direction*String(sortValue(a,key)).localeCompare(String(sortValue(b,key)),"en",{numeric:true}))
 const pages=Math.max(1,Math.ceil(rows.length/10))
 const page=Math.min(pages,Math.max(1,parseInt(params.get("page")||"1")||1))
 const orderBy=(newKey:string)=>update({sort:newKey,dir:newKey===key&&direction===1?"desc":"asc",page:null})
 return <>
 <Intro title="Purchase orders" sub={data.orders.length+" orders across "+data.suppliers.length+" suppliers"}>
 {can(data.role,"import")&&<button disabled={!allowed} className="pl-btn primary" onClick={()=>show("import")}><ArrowUpFromLine/>Import orders</button>}</Intro>
 <section className="pl-panel">
 <div className="pl-toolbar">
 <label className="pl-filter"><Search/><input aria-label="Filter orders" value={q} placeholder="Search orders, buyers or suppliers" onChange={e=>update({q:e.target.value,page:null})}/></label>
 <select aria-label="Order status" value={scope} onChange={e=>update({scope:e.target.value,page:null})}>{[["all","All orders"],["open","Open"],["risk","At risk"],["review","Needs review"],["clarify","Approval due"],["waiting","Awaiting reply"],["escalated","Escalated"],["closed","Closed"]].map(([k,label])=><option value={k} key={k}>{label}</option>)}</select>
 <select className="pl-mobile-sort" aria-label="Sort orders" value={key+":"+direction} onChange={e=>{const [sort,dir]=e.target.value.split(":");update({sort,dir:dir==="1"?"asc":"desc",page:null})}}><option value=":1">Sort by</option>{columns.flatMap(([value,label])=>[1,-1].map(dir=><option key={value+dir} value={value+":"+dir}>{label} {dir===1?"↑":"↓"}</option>))}</select>
 </div>
 <div className="pl-order-head pl-order-grid">{columns.map(([k,label])=><button key={k} className={key===k?"selected":""} onClick={()=>orderBy(k)}>{label} {k===key?(direction===1?"↑":"↓"):<ArrowUpDown/>}</button>)}</div>
 {rows.slice((page-1)*10,page*10).map(o=>{
 const split=nextDelivery(o)
 return <Link key={o.id} className="pl-order-grid pl-order" href={orderHref(o)}>
   <b className="pl-id">{o.id}</b><div>{o.supplier}<small>{o.item}</small></div><div><em>Original due</em>{formatDate(o.due)}</div>
   <div><em>Commitment</em>{split?number(split.quantity-split.received)+" · "+formatDate(split.date):o.status==="review"?"Proposal":"—"}</div>
   <div><em>Received</em>{number(o.received)} / {number(o.quantity)}</div><div><em>At risk</em>{number(summarize(o).shortfall)}</div><Status order={o}/>
 </Link>
 })}
 {!rows.length&&<Empty title="No orders found"><button className="pl-link" onClick={()=>update({q:null,scope:null,page:null})}>Clear filters</button></Empty>}
 <div className="pl-pager pl-between"><small>{rows.length} results · Page {page} of {pages}</small><div className="pl-buttons"><button aria-label="Previous page" className="pl-btn" disabled={page<=1} onClick={()=>update({page:String(page-1)})}><ChevronLeft/></button><button aria-label="Next page" className="pl-btn" disabled={page>=pages} onClick={()=>update({page:String(page+1)})}><ChevronRight/></button></div></div>
 </section>
 </>
}
