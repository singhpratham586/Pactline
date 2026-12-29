import { test } from 'node:test'
import { strict as assert } from 'node:assert'
import { createHmac,randomBytes } from 'node:crypto'
import { handle } from '../apps/api'
import { hash } from '../apps/api/access'
import { sqlite,type Store } from '../apps/api/store'
import type { State,Command } from '../packages/contracts'

type View=State&{workspaceId:string;isDemo:boolean;role:string;jobs:{status:string}[]}
function client(db:Store) {
  let cookie='',state:View
  async function request(path:string,payload?:unknown,expected=200,extra:Record<string,string>={}) {
    const req=new Request('http://localhost:3100/api/'+path,{
      method:payload===undefined?'GET':'POST',
      headers:{cookie,'Content-Type':'application/json',...extra},
      body:payload===undefined?undefined:JSON.stringify(payload)
    })
    const response=await handle(req,db)
    if(response.headers.has('set-cookie')) cookie=response.headers.get('set-cookie')!.split(';')[0]
    const value=await response.json()
    assert.ok(response.headers.get('x-request-id'))
    assert.equal(response.status,expected,value.error || path)
    if(value.orders) state=value
    return value
  }
  return {request, get state(){return state}, run:(command:Command,expected=200)=>request('command',{version:state.version,command},expected)}
}
const id='PO-10482'

test('API follows evidence → acceptance → one approval → escalation → receipts → reset',async()=>{
  process.env.PACT_MAIL='simulated'
  const db=sqlite(':memory:'), a=client(db), b=client(db)
  try {
    await a.request('health')
    await a.request('ready')
    await a.request('command',{version:1,command:{type:'accept',id}},401)
    await a.request('state')
    await b.request('state')
    const first=a.state.workspaceId
    assert.notEqual(first,b.state.workspaceId)
    await a.request('command',{version:a.state.version,command:{type:'accept',id}},409,{'x-workspace-id':b.state.workspaceId})
    await a.request('command',{workspaceId:b.state.workspaceId,version:a.state.version,command:{type:'accept',id}},403)
    await a.run({type:'tick',now:new Date().toISOString()},403)
    await a.run({type:'accept',id})
    const beforeEdit=a.state.version
    await a.run({type:'edit',id,text:'Please confirm the remaining 200 units.'})
    await a.request('command',{version:beforeEdit,command:{type:'approve',id}},409)
    const payload={command:{type:'approve',id},version:a.state.version}
    await Promise.all([a.request('command',payload),a.request('command',payload,409)])
    assert.equal(a.state.jobs.length,1)
    assert.equal(a.state.jobs[0].status,'sent')
    assert.equal(a.state.outbox[0].text,'Please confirm the remaining 200 units.')
    await a.run({type:'simulate',id,scenario:'late'})
    assert.equal(a.state.orders[0].status,'escalated')
    assert.equal(a.state.orders[0].received,0)
    await a.run({type:'receipt',id,quantity:300})
    await a.run({type:'receipt',id,quantity:201},422)
    await a.run({type:'receipt',id,quantity:200})
    await a.request('state')
    assert.equal(a.state.orders[0].status,'closed')
    assert.equal(a.state.orders[0].receipts.length,2)
    await b.request('state')
    assert.equal(b.state.orders[0].status,'review')
    await a.request('role',{role:'auditor'})
    await a.run({type:'accept',id},403)
    await a.request('reset',{},403)
    await a.request('role',{role:'demo'})
    await a.request('reset',{})
    assert.notEqual(a.state.workspaceId,first)
    assert.equal(await db.read(first),null)
    assert.ok(await db.read(b.state.workspaceId))
  } finally {await db.close()}
})

test('private roles, signed inbox, replay protection, workspace boundaries',async()=>{
  const db=sqlite(':memory:'), a=client(db), b=client(db), hook=client(db)
  const token=randomBytes(32).toString('hex'), secret=randomBytes(32).toString('hex')
  process.env.PACT_MEMBERS=JSON.stringify([{name:'Test buyer',role:'buyer',workspace:'example',tokenHash:hash(token)}])
  process.env.PACT_HOOK_SECRET=secret
  process.env.PACT_HOOK_WORKSPACE='example'
  delete process.env.PACT_MODEL_URL
  try {
    await a.request('login',{token:'bad'},401)
    await a.request('login',{token})
    assert.equal(a.state.role,'buyer')
    await a.run({type:'simulate',id,scenario:'duplicate'},403)
    await a.run({type:'approve',id},403)
    await a.request('role',{role:'demo'},403)
    await a.request('reset',{},403)
    await b.request('state')
    const event={from:'orders@alder.example',id,thread:'thread-'+id,text:'We will deliver 200 units on 21 September 2099.',eventId:'event-a'}
    const timestamp=String(Math.floor(Date.now()/1000))
    const signature=createHmac('sha256',secret).update(timestamp+'.'+JSON.stringify(event)).digest('hex')
    const headers={'x-event-timestamp':timestamp,'x-event-signature':signature}
    await hook.request('inbound',event,401)
    await hook.request('inbound',{...event,text:'Modified'},401,headers)
    assert.equal((await hook.request('inbound',event,200,headers)).duplicate,false)
    assert.equal((await hook.request('inbound',event,200,headers)).duplicate,true)
    await a.request('state')
    assert.equal(a.state.orders[0].messages.length,3)
    assert.equal(a.state.events[0].outcome,'skipped')
    await b.request('state')
    assert.equal(b.state.orders[0].messages.length,2)
    await a.request('logout',{})
    assert.equal(a.state.isDemo,true)
  } finally {
    delete process.env.PACT_MEMBERS
    delete process.env.PACT_HOOK_SECRET
    delete process.env.PACT_HOOK_WORKSPACE
    await db.close()
  }
})
