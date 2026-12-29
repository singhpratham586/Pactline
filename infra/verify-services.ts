import {strict as assert} from 'node:assert'
import {randomUUID} from 'node:crypto'
import {existsSync} from 'node:fs'
import {setTimeout as sleep} from 'node:timers/promises'
import {Queue,Worker} from 'bullmq'
import {postgres} from '../apps/api/store'
import {workspace} from '../apps/api/access'
import {enqueue} from '../apps/worker/outbox'
import {jobKey,plan,wake,type Wake} from '../apps/worker/scheduler'
import {reduce} from '../packages/domain'

if (existsSync('.env')) process.loadEnvFile('.env')

/** Integration exercise for a disposable local Compose installation only. */
async function main() {
  if (process.env.PACT_STORAGE!=='postgres' || process.env.PACT_MAIL!=='mailpit'
    || process.env.REDIS_URL!=='redis://127.0.0.1:6379'
    || process.env.DATABASE_URL!=='postgresql://procurement:local-development-only@127.0.0.1:5432/procurement')
    throw new Error('Use the local Compose database, Redis and Mailpit settings before this check.')
  const check=await fetch('http://127.0.0.1:8025/api/v1/messages',{signal:AbortSignal.timeout(2500),redirect:'error'})
  assert.ok(check.ok,'Start local Mailpit first.')
  const db=postgres(), suffix=randomUUID()
  const ws=workspace('demo-'+suffix,true), id='PO-10482'
  const actor={role:'demo' as const,name:'Local test buyer'}
  const connection={url:process.env.REDIS_URL,maxRetriesPerRequest:null,retryStrategy:()=>null}
  let queue:Queue<Wake>|undefined, worker:Worker<Wake>|undefined
  try {
    assert.equal(await db.create(ws),true)
    ws.data.state=reduce(ws.data.state,{type:'accept',id},actor)
    ws.data.state=reduce(ws.data.state,{type:'approve',id},actor)
    enqueue(ws)
    assert.equal(ws.data.jobs[0]?.mode,'Test')
    const committed=await Promise.all([db.save(ws),db.save(ws)])
    assert.equal(committed.filter(Boolean).length,1,'CAS must commit one of two concurrent approvals.')
    const stored=await db.read(ws.id)
    assert.ok(stored)
    const job=plan(stored)[0]
    assert.ok(job?.delivery)
    const name='coordination-check-'+suffix
    queue=new Queue<Wake>(name,{connection})
    worker=new Worker<Wake>(name,j=>wake(db,j.data),{connection})
    worker.on('error',()=>console.error('Check the local Redis connection.'))
    await worker.waitUntilReady()
    await queue.add('wake',job,{jobId:jobKey(job),removeOnComplete:true})
    const deadline=Date.now()+15000
    while(Date.now()<deadline) {
      const state=await db.read(ws.id)
      if(state?.data.jobs[0].status==='sent') {
        assert.equal(state.data.jobs[0].attempts,1)
        assert.ok(state.data.jobs[0].receipt)
        console.log('PostgreSQL approved one revision. BullMQ delivered the approved message to local SMTP.')
        return
      }
      await sleep(200)
    }
    throw new Error('No delivery acknowledgement. Check the local worker and Mailpit.')
  } finally {
    await worker?.close()
    await queue?.close()
    await db.forget(ws.id)
    await db.close()
  }
}

void main().catch(err=>{
  console.error(err instanceof Error && /^(Use the local|No delivery)/.test(err.message)
    ?err.message:'Local integration failed. Verify the three services and migration state.')
  process.exitCode=1
})
