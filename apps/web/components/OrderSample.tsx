'use client'
import Link from 'next/link'
import {useRef, useState} from 'react'
import {ArrowRight, ArrowUpRight, Box, CheckCheck, ChevronRight, Mail, X} from 'lucide-react'
import {motion, AnimatePresence} from 'framer-motion'
import {SAMPLE_ORDER as order,SAMPLE_REPLY,summarize,formatDate} from '../../../packages/domain'
import {brand} from '../../../packages/ui/brand'

const {confirmed,tentative} = summarize(order)
const labels = ['Reply','Review','Next action']
function Quantities({choose,selected}:{choose:(i:number)=>void;selected?:number}) {
  return <div className="split-summary">
    <div className="quantity-track" aria-hidden><i style={{width:(100*confirmed/order.quantity)+'%'}}/><i/></div>
    <div className="quantity-actions">{[confirmed,tentative].map((qty,i)=><button key={qty} onClick={()=>choose(i)} aria-pressed={selected===i} aria-label={'Show evidence for '+qty+' '+order.splits[i].certainty}>
      <b/>{qty} {order.splits[i].certainty}
    </button>)}</div>
  </div>
}

export function OrderSample() {
  const modal=useRef<HTMLDialogElement>(null)
  const [selected,select]=useState(0)
  const [step,setStep]=useState(0)
  function open(i=0) {
    setStep(0)
    select(i)
    modal.current?.showModal()
  }
  return <>
    <div className="beacon"><button onClick={()=>open()} aria-label="Inspect the sample order"><i/></button></div>
    <div className="glass-order" aria-label="Sample order">
      <button className="sample-heading" aria-label="Open sample order PO-10482" onClick={()=>open()}>
        <span className="package-mark"><Box size={23} strokeWidth={1.5}/></span>
        <span className="sample-title"><strong>{order.id}</strong><span>{order.supplier} <span>·</span> {order.quantity} units</span></span>
        <span className="sample-kicker">Sample</span><ArrowUpRight size={17}/>
      </button>
      <Quantities choose={open} />
    </div>
    <dialog ref={modal} className="sample-dialog" aria-labelledby="sample-title" onClick={e=>{if(e.currentTarget===e.target)modal.current?.close()}}>
      <div>
        <div className="sample-top"><div><span className="tiny-label">Sample order</span><h2 id="sample-title">{order.id} <span>· {order.supplier}</span></h2></div>
          <button className="round" onClick={()=>modal.current?.close()} aria-label="Close preview"><X size={19}/></button>
        </div>
        <div className="sample-tabs">{labels.map((name,i)=><button key={name} aria-pressed={i===step} onClick={()=>setStep(i)}>{name}</button>)}</div>
        <div className="sample-main">
          <div className="line-summary"><strong>{order.item}</strong><span>{order.quantity} units</span></div>
          <Quantities choose={i=>{select(i);setStep(0)}} selected={step===0?selected:undefined} />
          <AnimatePresence mode="wait" initial={false}>
            <motion.div className="sample-evidence" key={step} initial={{opacity:0,y:5}} animate={{opacity:1,y:0}} exit={{opacity:0}} transition={{duration:.12}}>
              {step===0?<><h3><Mail size={17}/> Supplier reply <span>14 Sep · 09:58 IST</span></h3>
                <blockquote>{order.splits.map((s,i)=><button key={s.id} aria-pressed={i===selected} onClick={()=>select(i)}>{s.quote}</button>)} {SAMPLE_REPLY.split(order.splits[1].quote)[1].trim()}</blockquote>
                <p>{selected===0?'A firm delivery date. The proposal needs buyer approval.':'“May arrive” leaves the date open. Follow up on '+formatDate(order.followUp!)+'.'}</p></>:
              step===1?<><h3><CheckCheck size={17}/> Proposed commitment</h3>
                <p>Originally due {formatDate(order.due)}. Assembly needs {order.quantity} units by {formatDate(order.needBy)}.</p>
                <p>Accept {confirmed} for {formatDate(order.splits[0].date)}. Keep the remaining {tentative} open. Even if they arrive on {formatDate(order.splits[1].date)}, assembly will be short.</p></>:
              <><h3><Mail size={17}/> Clarification draft</h3><blockquote>{order.draft}</blockquote><p>{order.owner} must approve the message before sending.</p></>}
            </motion.div>
          </AnimatePresence>
          <div className="sample-bottom"><span>Read-only preview</span>{step===2?<Link className="pill ink" href={brand.links.case}>Try this case <ArrowUpRight size={17}/></Link>:<button className="pill ink" onClick={()=>setStep(step+1)}>{labels[step+1]} <ChevronRight size={17}/></button>}</div>
        </div>
      </div>
    </dialog>
  </>
}
