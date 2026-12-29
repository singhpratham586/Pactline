import {test} from 'node:test'
import {strict as assert} from 'node:assert'
import {mkdtempSync,rmSync} from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {reduce} from '../packages/domain'
import {sqlite} from '../apps/api/store'
import {workspace} from '../apps/api/access'
import {jobKey,plan,reconcile,wake,type Wake} from '../apps/worker/scheduler'
import {enqueue} from '../apps/worker/outbox'

test('restart and queue loss reconstruct the waiting deadline, stale wake is inert',async()=>{
  process.env.PACT_MAIL='simulated'
  const dir=mkdtempSync(join(tmpdir(),'coord-worker-')),path=join(dir,'test.sqlite')
  let db=sqlite(path)
  try {
    const w=workspace('org-scheduler',true),id='PO-10482',actor={role:'admin' as const,name:'Test admin'}
    w.data.state=reduce(w.data.state,{type:'accept',id},actor)
    w.data.state=reduce(w.data.state,{type:'approve',id},actor)
    enqueue(w)
    assert.equal(plan(w).length,0,'demo clock must remain fixed')
    w.expires=null
    await db.create(w)
    const original=plan(w)[0]
    await db.close()
    db=sqlite(path)
    let queue:Wake[]=[]
    const publish=async(job:Wake)=>{queue.push(job)}
    await reconcile(db,publish)
    queue=[]
    await reconcile(db,publish)
    assert.equal(queue.length,1)
    assert.equal(jobKey(queue[0]),jobKey(original))
    assert.equal(queue[0].at,Date.parse('2026-09-15T04:30:00Z'))
    await wake(db,original,original.at-1)
    assert.equal((await db.read(w.id))!.data.state.orders[0].status,'waiting')
    await wake(db,original,original.at)
    await wake(db,original,original.at+86400000)
    const result=(await db.read(w.id))!
    assert.equal(result.rev,w.rev+1)
    assert.equal(result.data.state.orders[0].status,'clarify')
    assert.equal(result.data.jobs.length,1)
    assert.equal(result.data.state.outbox.length,1,'reminder still needs approval')
  } finally {await db.close();rmSync(dir,{recursive:true,force:true})}
})
