import { deliver, idempotency, mailMode, type Mailer, type Result } from '../../packages/adapters/mail'
import type { Outbound } from '../../packages/contracts'
import { audit, inWorkingHours } from '../../packages/domain/workflow'
import { hash } from '../api/access'
import type { Delivery, Snapshot, Store } from '../api/store'

const digest=(m:Outbound)=>hash(JSON.stringify([m.id,m.orderId,m.channel,m.version,m.to,m.text,m.at]))

/** Executed in memory before the single CAS commit of the buyer's decision. */
export function enqueue(ws:Snapshot) {
  const {state,jobs}=ws.data
  for (const msg of state.outbox) {
    if (jobs.some(j=>j.id===msg.id)) continue
    const mode=msg.channel==='meeting' ? 'Simulated' : mailMode(ws.id)
    const job:Delivery={id:msg.id,orderId:msg.orderId,mode,status:'pending',attempts:0,
      detail:'Awaiting delivery worker.',next:Date.now(),payloadHash:digest(msg)}
    const reason=blocked(ws,job,msg)
    if (reason) {
      job.status='skipped'
      job.detail=reason
      audit(state,'Delivery worker',job.orderId,'Delivery skipped',reason,job.id,'skipped')
    } else if (mode==='Simulated') {
      // The simulated provider's sole effect is its unique receipt in this transaction.
      job.receipt='simulation-'+idempotency(ws.id,msg.id)
      job.status='sent'
      job.attempts=1
      job.detail='Captured in this workspace. No external delivery.'
      audit(state,'Delivery worker',job.orderId,msg.channel==='meeting'?'Meeting simulated':'Email simulated',job.detail,job.id)
    }
    jobs.push(job)
  }
}

function blocked(ws:Snapshot,job:Delivery,msg?:Outbound):string|null {
  if (!msg || digest(msg)!==job.payloadHash) return 'Approved content has changed.'
  if (job.mode!=='Simulated' && (mailMode(ws.id)!==job.mode || msg.channel!=='email'))
    return 'Provider mode changed. Fresh approval required.'
  const order=ws.data.state.orders.find(o=>o.id===msg.orderId)
  if (!order || order.status==='closed' || order.version!==msg.version+1)
    return 'The case was closed or this version superseded.'
  const contact=ws.data.state.suppliers.find(s=>s.name===order.supplier && s.verified && !s.optedOut)
  if (!contact || msg.to!==contact.email) return 'The verified recipient is no longer available.'
  if (job.mode==='Live' && (ws.expires!==null || !inWorkingHours(contact,new Date().toISOString())))
    return 'Live delivery outside an authorized workspace or contact window is blocked.'
  const action=msg.channel==='email'?'approve':'meeting'
  if (!order.approvals.some(a=>a.version===msg.version && a.text===msg.text && a.to===msg.to && a.action===action))
    return 'No matching immutable approval.'
  return null
}

/** Commit a claim before calling the provider. Never resend a claim with an unknown outcome. */
export async function dispatch(db:Store,tenant:string,id:string,send:Mailer=deliver) {
  const ws=await db.read(tenant)
  const job=ws?.data.jobs.find(j=>j.id===id)
  if (!ws || !job || job.next>Date.now()) return
  if (job.status==='sending') {
    job.status='uncertain'
    job.detail='The worker stopped during delivery. Check provider logs.'
    audit(ws.data.state,'Delivery worker',job.orderId,'Reconciliation required',job.detail,id,'failed')
    await db.save(ws)
    return
  }
  if (job.status!=='pending') return
  const msg=ws.data.state.outbox.find(m=>m.id===job.id)
  const reason=blocked(ws,job,msg)
  if (!msg || reason) {
    job.status='skipped'
    job.detail=reason || 'Missing payload.'
    audit(ws.data.state,'Delivery worker',job.orderId,'Delivery skipped',job.detail,id,'skipped')
    await db.save(ws)
    return
  }
  job.status='sending'
  job.attempts++
  job.next=Date.now()+60000
  if (!await db.save(ws)) return
  let result:Result
  try {
    result=await send(msg,idempotency(ws.id,msg.id),job.mode)
  } catch {
    result={status:'uncertain',detail:'Check provider logs. No automatic retry after a lost response.'}
  }
  // Merge acknowledgement into current state without clobbering intervening buyer edits.
  for (let attempt=0;attempt<4;attempt++) {
    const current=await db.read(tenant)
    const claimed=current?.data.jobs.find(j=>j.id===id)
    if (!current || !claimed || claimed.status!=='sending') return
    claimed.status=result.status
    if (result.status==='sent') {
      claimed.receipt=result.receipt
      claimed.detail=job.mode==='Test'?'Captured by local Mailpit.':'Provider accepted the approved message.'
    } else {
      claimed.detail=result.detail
      if (result.retryable && result.status==='failed' && claimed.attempts<3) {
        claimed.status='pending'
        claimed.next=Date.now()+5000*2**(claimed.attempts-1)
      }
    }
    audit(current.data.state,'Delivery worker',job.orderId,
      result.status==='sent'?'Email accepted':result.status==='uncertain'?'Reconciliation required':'Delivery failed',
      claimed.detail,id,result.status==='sent'?'success':'failed')
    if (await db.save(current)) return
  }
}

export function replay(ws:Snapshot,id:string,actor:string) {
  const job=ws.data.jobs.find(j=>j.id===id && j.status==='failed')
  if (!job) throw new Error('Only a verified failed delivery is replayable.')
  const reason=blocked(ws,job,ws.data.state.outbox.find(m=>m.id===id))
  if (reason) throw new Error(reason)
  job.next=Date.now()
  job.status='pending'
  job.detail='Manual replay requested.'
  ws.data.state.version++
  audit(ws.data.state,actor,job.orderId,'Replay requested',job.detail,id)
}
