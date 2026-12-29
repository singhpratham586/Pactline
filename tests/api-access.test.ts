import { test } from 'node:test'
import { strict as assert } from 'node:assert'
import { loadSession, newDemo, guard } from '../apps/api/access'
import { sqlite } from '../apps/api/store'

test('sessions expire, isolates survive individual reset, and revisions prevent lost updates',async()=>{
  const db=sqlite(':memory:'), base='http://localhost:3100/api/state'
  try {
    const headers=new Headers()
    const {ws}=await newDemo(db,new Request(base),headers)
    const other=await newDemo(db,new Request(base),new Headers())
    assert.notEqual(ws.id,other.ws.id)
    const request=new Request(base,{headers:{cookie:headers.get('set-cookie')!.split(';')[0]}})
    assert.equal((await loadSession(db,request))?.ws.id,ws.id)
    const first=await db.read(ws.id), second=await db.read(ws.id)
    first!.data.state.version++
    assert.equal(await db.save(first!),true)
    assert.equal(await db.save(second!),false)
    await db.forget(ws.id)
    assert.equal(await loadSession(db,request),null)
    assert.ok(await db.read(other.ws.id))
    await db.grant({id:'expired',actor:other.s.actor,workspaceId:other.ws.id,expires:Date.now()-1})
    assert.equal(await db.session('expired'),null)
    await assert.rejects(guard(new Request(base,{headers:{origin:'https://foreign.example'}}),'state'),/Cross-origin/)
  } finally { await db.close() }
})
