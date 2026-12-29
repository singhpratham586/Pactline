'use client'
import {useEffect, useRef, useState} from 'react'
import { motion, AnimatePresence, useInView, useReducedMotion } from 'framer-motion'
import { AlarmClock, ArrowUpRight, BadgeCheck, Boxes, ClipboardCheck, Database, FileSearch, GitBranch, Mail, Pause, Play, Send, Server, ShieldCheck, Workflow as Flow } from 'lucide-react'
import Link from 'next/link'
import { SAMPLE_ORDER as order, formatDate, summarize } from '../../../packages/domain'
import { brand } from '../../../packages/ui/brand'

const {confirmed,tentative}=summarize(order)
const stages=[
  {name:'Detect delay',icon:AlarmClock,actor:'Schedule agent',title:'The due date has passed.',body:'500 housings were due on 11 September. With no receipts recorded, Pactline flags the order and checks the supplier thread.',note:'Original due date',value:formatDate(order.due),context:'Assembly needs 500 by '+formatDate(order.needBy)},
  {name:'Read reply',icon:FileSearch,actor:'Inbox agent',title:'One reply, two levels of certainty.',body:'The supplier commits to 300 units. The other 200 are tentative. “Tomorrow” sets the next follow-up for 15 September.',note:'Alder Works · Supplier reply',value:order.splits[0].quote,context:order.splits[1].quote},
  {name:'Get approval',icon:ShieldCheck,actor:'Buyer decision',title:'You approve the commitment.',body:'Maya accepts the confirmed portion. She checks the recipient and the exact clarification before it leaves the outbox.',note:'Proposed clarification',value:order.draft,context:'Approval required · Maya Rao'},
  {name:'Flag shortfall',icon:Send,actor:'Planning agent',title:'A firm date can still be late.',body:'Alder Works confirms the last 200 for 21 September. Assembly still needs them by 17 September, so Pactline alerts Leah Kim in assembly planning.',note:'Assembly shortfall',value:tentative+' at risk',context:confirmed+' promised on time · '+tentative+' confirmed late'},
  {name:'Verify receipt',icon:ClipboardCheck,actor:'Receiving team',title:'Receipts close the case.',body:'The buyer records each delivery against the order line. When the second receipt brings the total to 500, the case closes and keeps its history.',note:'Accepted receipts',value:'500 of 500',context:'300 housings + 200 housings · Case closed'}
]
const architecture=[
  {name:'Inputs',icon:Mail,actor:'Intake',title:'Match the sender to the order.',body:'The inbox checks the verified contact, conversation and purchase order. Conflicting references go to a buyer for review.',note:'Sources',value:'Email · CSV · Transcript',context:'Alder Works → PO-10482'},
  {name:'Extraction',icon:Boxes,actor:'Agent workflow',title:'Check every proposed change.',body:'The demo uses deterministic rules. The extraction step validates the quoted text, dates and open quantity before presenting a proposal.',note:'Evidence',value:order.splits[0].quote,context:'300 units · Delivery · Confirmed by supplier'},
  {name:'Policy',icon:BadgeCheck,actor:'API',title:'Bind each decision to a version.',body:'The server checks the role, workspace and order version. An edited draft needs fresh approval. Supplier text cannot change the recipient.',note:'Approval scope',value:'Text + recipient + version',context:'Only authorised buyers can approve a send.'},
  {name:'Storage',icon:Database,actor:'Persistence',title:'Keep decisions and jobs together.',body:'A single transaction records the new case, audit trail and approved outbound job. The local demo uses SQLite. The deployment path uses PostgreSQL.',note:'Durable record',value:'Order → Case → Outbox',context:'Each event keeps its evidence and run ID.'},
  {name:'Delivery',icon:Server,actor:'Worker',title:'Recheck before acting.',body:'The worker reloads the latest state, skips obsolete actions and stops for uncertain outcomes. The demo uses a simulated mailbox and clock.',note:'Deployment path',value:'BullMQ + Redis',context:'The worker can rebuild schedules from stored cases.'}
]
export function Workflow(){
  const [technical,setTechnical]=useState(false)
  const [index,set]=useState(0)
  const [playing,play]=useState(true)
  const section=useRef<HTMLElement>(null)
  const visible=useInView(section,{amount:.28})
  const reduced=useReducedMotion()
  const nodes=technical?architecture:stages
  const stage=nodes[index]
  const run=playing&&visible&&!reduced
  useEffect(()=>{
    if(!run)return
    const timer=setInterval(()=>{if(!document.hidden)set(n=>(n+1)%nodes.length)},6500)
    return ()=>clearInterval(timer)
  },[nodes,run])
  return <section ref={section} id="workflow" className="band workflow">
    <div className="band-head reveal">
      <div><div className="eyebrow"><Flow size={18}/> How it works</div><h2>{technical?'Inside '+brand.name+'.':'From overdue to received.'}</h2></div>
      <button className="switch-view" aria-pressed={technical} onClick={()=>{setTechnical(!technical);set(0);play(false)}}>
        <GitBranch size={17}/>{technical?'View order workflow':'Explore architecture'}
      </button>
    </div>
    <div className="pipeline" aria-label={technical?'Interactive architecture diagram':'Agent pipeline'}>
      {nodes.map(({icon:Icon,name},i)=><button key={name} aria-pressed={index===i} onClick={()=>{set(i);play(false)}} className={index>i?'done':''}>
        <span className="node-disc"><Icon size={23} strokeWidth={1.6}/></span>
        <span>{name}</span>
        {i<nodes.length-1&&<span className="wire">{index===i&&run&&<i/>}</span>}
      </button>)}
    </div>
    <div className="agent-panel">
      <AnimatePresence mode="wait" initial={false}>
        <motion.div key={stage.name} className="agent-detail" initial={{opacity:0,y:8}} animate={{opacity:1,y:0}} exit={{opacity:0}} transition={{duration:.18}}>
          <div className="step-story">
            <div className="tiny-label">0{index+1} / 05 &nbsp;·&nbsp; {stage.actor}</div>
            <h3>{stage.title}</h3>
            <p>{stage.body}</p>
            <Link href={brand.links.case}>Open {order.id} <ArrowUpRight size={16}/></Link>
          </div>
          <div className="step-data"><small>{stage.note}</small>
            <strong className={stage.value.length>30?'prose-value':''}>{stage.value}</strong>
            <span>{stage.context}</span>
          </div>
        </motion.div>
      </AnimatePresence>
      {!reduced&&<button className="pipeline-toggle" onClick={()=>play(!playing)} aria-label={playing?'Pause workflow':'Play workflow'}>{playing?<Pause size={16}/>:<Play size={16}/>}</button>}
    </div>
  </section>
}
