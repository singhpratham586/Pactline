import { addDays, reduce, summarize } from '../../packages/domain'
import { hash } from '../api/access'
import type { Snapshot, Store } from '../api/store'
import { dispatch, enqueue } from './outbox'

export type Wake = {tenant:string; rev:number; at:number; delivery?:string}
export function jobKey(wake:Wake) {
  return hash(JSON.stringify([wake.tenant,wake.rev,wake.at,wake.delivery || 'clock']))
}

/** A short-lived wake is only a hint. The durable order state owns all decisions. */
export function plan(ws:Snapshot):Wake[] {
  const base={tenant:ws.id,rev:ws.rev}
  const jobs:Wake[]=ws.data.jobs.filter(j=>j.status==='pending' || j.status==='sending')
    .map(j=>({...base,at:j.next,delivery:j.id}))
  // Session expiration follows wall time. Demo workflow dates advance only through explicit input.
  if (ws.expires!==null) return jobs
  const dates:string[]=[]
  for (const o of ws.data.state.orders) {
    if (!o.deadline) continue
    if (o.status==='waiting') dates.push(o.deadline)
    else if (o.status==='monitoring') dates.push(addDays(o.deadline,1))
    else if ((o.status==='review' || o.status==='clarify') && summarize(o).shortfall>0) dates.push(o.needBy)
  }
  if (dates.length) jobs.push({...base,at:Date.parse(dates.sort()[0]+'T10:00:00+05:30')})
  return jobs
}

export async function wake(db:Store, job:Wake, now=Date.now()) {
  if (now<job.at) return
  const ws=await db.read(job.tenant)
  if (!ws || ws.rev!==job.rev) return
  if (job.delivery) {
    await dispatch(db,job.tenant,job.delivery)
    return
  }
  if (ws.expires!==null || !plan(ws).some(j=>!j.delivery && j.at===job.at) || Date.parse(ws.data.state.now)>now) return
  ws.data.state=reduce(ws.data.state,{type:'tick',now:new Date(now).toISOString()},{role:'admin',name:'Schedule agent'})
  enqueue(ws)
  await db.save(ws)
}

export async function reconcile(db:Store, publish?:(j:Wake)=>Promise<void>) {
  await db.expire()
  for (const ws of await db.scan()) {
    for (const job of plan(ws)) {
      if (publish) await publish(job)
      else if(job.at<=Date.now()) await wake(db,job)
    }
  }
}
