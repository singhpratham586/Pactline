import test from 'node:test'
import assert from 'node:assert/strict'
import {
  seed,reduce,addDays,priority,summarize,today,formatDate,validDate,SAMPLE_REPLY,SAMPLE_ORDER,
  type Actor,type Command,type OrderInput,type State
} from '../packages/domain'
import {extract,validateProposal} from '../packages/agent'

const actor:Actor={role:'demo',name:'Maya Rao'}
const admin:Actor={role:'admin',name:'Intake'}
const id='PO-10482'
const accept:Command={type:'accept',id}
const approve:Command={type:'approve',id}
const day:Command={type:'advance',days:1}
const close:Command={type:'close',id,reason:'Production plan changed'}
const late:Command={type:'simulate',id,scenario:'late'}
const run=(...commands:Command[])=>commands.reduce((s,c)=>reduce(s,c,actor),seed())
const next=(s:State,c:Command)=>reduce(s,c,actor)
const context={orderId:id,timezone:'Asia/Kolkata',remaining:500,now:seed().now}
const incoming=(text:string):Extract<Command,{type:'inbound'}>=>({
  type:'inbound',from:'orders@alder.example',eventId:'event-a',thread:'thread-PO-10482',text,id
})

test('sample is deterministic, a fresh instance, and first in the action queue',()=>{
  const s=seed()
  assert.deepEqual(s,seed())
  assert.equal(s.orders.slice().sort((a,b)=>priority(b,s.now)-priority(a,s.now))[0].id,id)
  assert.equal(summarize(s.orders[0]).promised,0)
  assert.equal(summarize(s.orders[0]).shortfall,500)
  const revised=next(s,accept)
  assert.equal(revised.orders[0].status,'clarify')
  assert.deepEqual(s.orders[0],SAMPLE_ORDER)
  assert.deepEqual(seed(),s)
})

test('canonical extraction separates actual arrival, tentative delivery and follow-up',()=>{
  const p=extract(SAMPLE_REPLY,context)
  assert.equal(p.followUp,'2026-09-15')
  assert.equal(p.issue,null)
  assert.deepEqual(p.items,SAMPLE_ORDER.splits.map(({date,quote,event,quantity,certainty})=>({date,quote,event,quantity,certainty})))
  assert.equal(formatDate('2026-09-17'),'17 Sep')
  assert.equal(validDate('2026-02-29'),false)
  assert.equal(addDays('2028-02-28',1),'2028-02-29')
  assert.equal(today('2026-09-14T18:45:00Z'),'2026-09-15')
  assert.equal(today('2026-09-14T18:45:00Z','America/Chicago'),'2026-09-14')
})

test('one immutable versioned approval per message, exact buyer text and recipient',()=>{
  const text='Can the remaining 200 arrive before assembly?'
  const before=run(accept,{type:'edit',id,text})
  const o=before.orders[0]
  assert.equal(o.splits[1].accepted,false)
  assert.equal(o.splits[0].accepted,true)
  assert.equal(summarize(o).shortfall,200)
  assert.equal(summarize(o).promised,300)
  const after=next(before,approve)
  const m=after.outbox[0]
  assert.equal(m.text,text)
  assert.equal(m.version,o.version)
  assert.equal(m.to,'orders@alder.example')
  assert.equal(after.orders[0].approvals[1].actor,actor.name)
  assert.equal(after.orders[0].approvals[1].at,after.now)
  assert.equal(after.orders[0].approvals[1].version,m.version)
  assert.equal(after.orders[0].deadline,'2026-09-15')
  assert.throws(()=>next(after,approve),/no draft/i)
  assert.throws(()=>next(after,{type:'edit',id,text:'Changed'}),/no longer/i)
  assert.equal(after.outbox.length,1)
})

test('a confirmed late delivery still leaves the assembly shortage, even if accepted',()=>{
  const s=run(accept,approve,late)
  const o=s.orders[0]
  assert.equal(o.status,'escalated')
  assert.equal(o.owner,s.settings.escalationOwner)
  assert.equal(o.splits[1].date,'2026-09-21')
  assert.equal(o.splits[1].certainty,'confirmed')
  assert.equal(o.revisions[0][1].certainty,'tentative')
  assert.equal(o.received,0)
  assert.equal(o.needBy,'2026-09-17')
  assert.equal(o.due,'2026-09-11')
  const r=next(s,accept).orders[0]
  assert.equal(summarize(r).accepted,500)
  assert.equal(summarize(r).promised,300)
  assert.equal(summarize(r).shortfall,200)
  assert.equal(r.status,'escalated')
  assert.equal(r.received,0)
})

test('receipts are allocated once to delivery balances, with full closure only at 500',()=>{
  const s=run(accept,approve,late,{type:'receipt',id,quantity:120,splitId:'split-1'})
  const first=s.orders[0]
  assert.equal(summarize(first).promised,180)
  assert.equal(summarize(first).remaining,380)
  assert.equal(summarize(first).shortfall,200)
  assert.deepEqual(first.receipts[0].allocations,[{splitId:'split-1',quantity:120}])
  assert.throws(()=>next(s,{type:'receipt',id,quantity:200,splitId:'split-1'}),/balance/)
  const t=next(s,{type:'receipt',id,quantity:180})
  assert.equal(summarize(t.orders[0]).shortfall,200)
  assert.equal(t.orders[0].status,'escalated')
  assert.throws(()=>next(t,{type:'receipt',id,quantity:201}),/balance/)
  const u=next(t,{type:'receipt',id,quantity:200})
  assert.equal(u.orders[0].status,'closed')
  assert.equal(u.orders[0].received,500)
  assert.equal(u.events[0].action,'Case resolved')
  assert.equal(u.orders[0].deadline,null)
  assert.equal(summarize(u.orders[0]).shortfall,0)
})

test('advancing the clock never auto-sends a reminder, and enforces an attempt cap',()=>{
  const waiting=run(accept,approve,{type:'simulate',id,scenario:'none'})
  const restarted=JSON.parse(JSON.stringify(waiting)) as State
  const due=next(restarted,day)
  assert.equal(due.orders[0].status,'clarify')
  assert.equal(due.outbox.length,1)
  const exhausted=next(next(due,approve),day)
  assert.equal(exhausted.orders[0].status,'escalated')
  assert.match(exhausted.orders[0].reason,/limit/i)
  assert.equal(exhausted.outbox.length,2)
  assert.notEqual(exhausted.outbox[0].id,exhausted.outbox[1].id)
  assert.throws(()=>next(exhausted,approve))
  assert.equal(next(exhausted,day).outbox.length,2)
})

test('closing an issue never fabricates receipt or reopens a stale timer',()=>{
  const s=run(accept,approve,close,day)
  assert.equal(s.orders[0].status,'closed')
  assert.equal(s.orders[0].received,0)
  assert.equal(s.orders[0].approvals.at(-1)?.text,close.reason)
  assert.equal(s.orders[0].deadline,null)
  assert.equal(s.outbox.length,1)
  assert.throws(()=>run({type:'close',id,reason:'  '}))
})

test('cross-thread, cross-order and unverified sender replies require explicit review',()=>{
  const base=incoming(SAMPLE_REPLY)
  for(const input of [{...base,id:'PO-10481'},{...base,thread:'other'},{...base,from:'evil@example.test'},{...base,text:'PO-1 and PO-10482'}]) {
    const s=reduce(seed(),input,admin)
    assert.equal(s.unmatched.length,2)
    assert.deepEqual(s.orders,seed().orders)
    assert.equal(s.outbox.length,0)
  }
  assert.throws(()=>run({type:'link',id,messageId:'unlinked-1'}))
  const s=run({type:'link',id:'PO-10476',messageId:'unlinked-1'})
  assert.equal(s.unmatched.length,0)
  assert.equal(s.orders[1].status,'review')
})

test('deduplication has no second effect and conflicting revisions preserve accepted evidence',()=>{
  const event=incoming('We will deliver 500 units on 23 September.')
  const s=reduce(run(accept,approve),event,admin)
  assert.equal(s.orders[0].status,'manual')
  assert.equal(s.orders[0].splits[0].accepted,true)
  assert.equal(s.orders[0].revisions.at(-1)?.[0].quantity,500)
  const duplicate=reduce(s,event,admin)
  assert.deepEqual(duplicate.orders,s.orders)
  assert.deepEqual(duplicate.outbox,s.outbox)
  assert.equal(duplicate.events[0].outcome,'skipped')
})

test('a model timeout or inaccurate source routes to manual review',()=>{
  const event=incoming(SAMPLE_REPLY)
  const proposal=extract(SAMPLE_REPLY,context)
  proposal.items[1].certainty='confirmed'
  assert.ok(validateProposal(SAMPLE_REPLY,context,proposal).issue)
  for(const output of [proposal,{items:[],issue:'Timeout',followUp:null}]) {
    const state=reduce(seed(),{...event,proposal:output},admin)
    assert.equal(state.orders[0].status,'manual')
    assert.equal(state.outbox.length,0)
    assert.throws(()=>next(state,accept))
  }
})

test('server command envelope rejects extra fields, disallowed roles and tentative promotions',()=>{
  const s=run(accept)
  assert.throws(()=>next(s,{...approve,to:'redirect@example.test'} as Command))
  for(const role of ['auditor','buyer'] as const) assert.throws(()=>reduce(s,approve,{...actor,role}),/permission/i)
  assert.throws(()=>next(s,incoming(SAMPLE_REPLY)),/permission/i)
  assert.throws(()=>next(s,{type:'tick',now:s.now}),/permission/i)
  assert.throws(()=>run({type:'correct',id,quantity:200,date:'2026-09-21',certainty:'confirmed',quote:SAMPLE_ORDER.splits[1].quote,messageId:'mail-2'}))
  assert.throws(()=>run({type:'receipt',id,quantity:0}))
  assert.throws(()=>run({type:'receipt',id,quantity:0.2}))
  assert.throws(()=>run({type:'receipt',id,quantity:Number.NaN}))
  assert.equal(s.outbox.length,0)
})

test('contact consent, local meeting hours, voice transcripts and handoff',()=>{
  const off:Command={type:'contact',name:'Alder Works',voiceConsent:false,optedOut:true}
  const transcript:Command={type:'transcript',channel:'voice',id,text:SAMPLE_REPLY}
  assert.throws(()=>run(accept,off,approve),/opted out/)
  assert.throws(()=>run(off,transcript),/opted out/)
  assert.throws(()=>run({type:'meeting',id,at:'2026-09-14T15:00:00.000Z'}),/hours/)
  const call=run(transcript)
  assert.equal(call.orders[0].messages.at(-1)?.channel,'voice')
  assert.equal(call.orders[0].splits[1].certainty,'tentative')
  const meeting=run({type:'meeting',id,at:'2026-09-15T05:00:00.000Z'},{...transcript,channel:'meeting'})
  assert.equal(meeting.outbox[0].channel,'meeting')
  assert.equal(meeting.orders[0].status,'review')
  const handoff=run({...transcript,text:'Please stop calling and speak to a human.'})
  assert.equal(handoff.orders[0].status,'manual')
  assert.equal(handoff.suppliers[0].optedOut,true)
})

test('CSV inputs are normalized, validated and deduplicated, with no inferred permissions',()=>{
  const row:OrderInput={id:'PO-20267',supplier:'Other Parts',owner:'X',quantity:10,due:'2026-09-14',needBy:'2026-09-16',item:'Sprockets'}
  const imported:Command={type:'import',rows:[row,row]}
  const s=run(imported,imported)
  assert.equal(s.orders.length,seed().orders.length+1)
  assert.equal(s.suppliers.at(-1)?.verified,false)
  assert.throws(()=>next(s,{type:'approve',id:row.id}),/verified/)
  assert.throws(()=>run({type:'import',rows:[{...row,due:'2026-09-31'}]}))
})

test('ERP acknowledgements need a matching external revision',()=>{
  const s=run({type:'receipt',id,quantity:70},{type:'erpConflict',id})
  assert.throws(()=>next(s,{type:'erp',id,version:1}),/conflict/)
  const synced=next(s,{type:'erp',id,version:2})
  assert.equal(synced.orders[0].erpReceived,70)
  assert.equal(synced.orders[0].erpVersion,3)
  assert.throws(()=>next(synced,{type:'erp',id,version:3}),/already/)
})

test('a selected quote cannot strip conditional terms or move a different line into this order',()=>{
  const quote='we will deliver 200 units on 17 September.'
  const event=incoming('If approved, '+quote)
  const conditional=reduce(seed(),event,admin)
  assert.equal(conditional.orders[0].splits[0].certainty,'tentative')
  const messageId=conditional.orders[0].messages.at(-1)!.id
  assert.throws(()=>next(conditional,{type:'correct',id,quote,messageId,quantity:200,date:'2026-09-17',certainty:'confirmed'}))
  const wrongLine=reduce(seed(),incoming('PO-10482-2. We will deliver 200 units on 17 September.'),admin)
  assert.equal(wrongLine.unmatched.length,2)
  assert.deepEqual(wrongLine.orders[0],seed().orders[0])
})

test('explicit buyer corrections preserve the original revision and scope of the draft',()=>{
  const original=SAMPLE_ORDER.splits[0]
  const downgrade=run({type:'correct',id,quantity:original.quantity,date:original.date,
    quote:original.quote,messageId:original.messageId,certainty:'tentative'})
  const o=downgrade.orders[0]
  assert.equal(o.revisions[0][0].certainty,'confirmed')
  assert.equal(o.status,'clarify')
  assert.equal(summarize(o).shortfall,500)
  assert.match(o.draft,/500 units/)
  assert.throws(()=>next(downgrade,accept))
})

test('quantity ranges, uncertain context and calendar months do not confer certainty',()=>{
  for(const phrase of ['100–200 units','100 to 200 units','100 or 200 units','100/200 units']) {
    assert.ok(extract('We will deliver '+phrase+' on 17 September.',context).issue)
  }
  assert.ok(extract('Provisional plan. We will deliver 200 units on 16 September.',context).issue)
  assert.equal(extract('We will deliver 40 units on 1 May 2027.',context).items[0].certainty,'confirmed')
  assert.equal(extract('We may deliver 40 units on 1 May 2027.',context).items[0].certainty,'tentative')
})

test('partial and ambiguous simulations do not silently alter approved deliveries',()=>{
  const pending=run(accept,approve)
  const partial=next(pending,{type:'simulate',id,scenario:'partial'})
  assert.equal(partial.orders[0].status,'review')
  assert.equal(summarize(partial.orders[0]).promised,300)
  const accepted=next(partial,accept).orders[0]
  assert.equal(summarize(accepted).promised,400)
  assert.equal(summarize(accepted).shortfall,100)
  assert.match(accepted.draft,/100 units/)
  for(const scenario of ['changed','ambiguous'] as const) {
    const manual=next(pending,{type:'simulate',id,scenario})
    assert.equal(manual.orders[0].status,'manual')
    assert.equal(summarize(manual.orders[0]).promised,300)
    assert.equal(manual.orders[0].deadline,null)
    assert.equal(next(manual,day).outbox.length,1)
  }
})

test('shipping dates do not count toward assembly and superseded timers do not send',()=>{
  const pending=run(accept,approve)
  const s=reduce(pending,incoming('We will ship 200 units on 16 September.'),admin)
  assert.equal(s.orders[0].splits[1].event,'shipment')
  assert.equal(s.orders[0].status,'clarify')
  assert.equal(summarize(s.orders[0]).shortfall,200)
  assert.throws(()=>next(s,accept))
  const closed=next(s,{type:'receipt',id,quantity:500})
  assert.equal(next(closed,day).orders[0].status,'closed')
  assert.equal(next(closed,day).outbox.length,1)
})

