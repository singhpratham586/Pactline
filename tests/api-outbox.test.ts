import { test } from 'node:test'
import { strict as assert } from 'node:assert'
import { workspace } from '../apps/api/access'
import { sqlite } from '../apps/api/store'
import { dispatch, enqueue, replay } from '../apps/worker/outbox'
import { approveDraft } from '../packages/domain/workflow'
import { accept } from '../packages/domain/evidence'

function approval() {
  const ws=workspace('demo-queue',true), {state}=ws.data, o=state.orders[0]
  const actor={role:'demo' as const,name:'Maya Rao'}
  accept(state,o,actor)
  o.version++
  approveDraft(state,o,actor)
  o.version++
  enqueue(ws)
  return ws
}

test('only one simulated receipt, even when enqueuing the same version twice',()=>{
  process.env.PACT_MAIL='simulated'
  const ws=approval()
  enqueue(ws)
  assert.equal(ws.data.jobs.length,1)
  assert.equal(ws.data.jobs[0].status,'sent')
  assert.ok(ws.data.jobs[0].receipt)
})

test('concurrent claims send once; timeout never retries automatically',async()=>{
  process.env.PACT_MAIL='mailpit'
  const db=sqlite(':memory:'), ws=approval(),id=ws.data.jobs[0].id
  await db.create(ws)
  let calls=0
  const lost=async()=>{calls++;throw new Error('timeout')}
  try {
    await Promise.all([dispatch(db,ws.id,id,lost), dispatch(db,ws.id,id,lost)])
    await dispatch(db,ws.id,id,lost)
    assert.equal(calls,1)
    const latest=await db.read(ws.id)
    assert.equal(latest!.data.jobs[0].status,'uncertain')
    assert.throws(()=>replay(latest!,id,'Auditor'),/verified failed/)
  } finally { await db.close() }
})

test('changed version, recipient or payload and revoked consent all block pending sends',async()=>{
  process.env.PACT_MAIL='mailpit'
  for (const alteration of ['edit','recipient','payload','opt-out']) {
    const db=sqlite(':memory:'),ws=approval(),id=ws.data.jobs[0].id
    if(alteration==='edit') ws.data.state.orders[0].version++
    if(alteration==='payload') ws.data.state.outbox[0].text='Unapproved'
    if(alteration==='recipient') ws.data.state.suppliers[0].email='wrong@example.test'
    if(alteration==='opt-out') ws.data.state.suppliers[0].optedOut=true
    await db.create(ws)
    let sends=0
    try {
      await dispatch(db,ws.id,id,async()=>{sends++;return {status:'sent',receipt:'oops'}})
      assert.equal(sends,0)
      assert.equal((await db.read(ws.id))!.data.jobs[0].status,'skipped')
    } finally {await db.close()}
  }
})
