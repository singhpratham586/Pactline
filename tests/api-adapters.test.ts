import {test} from 'node:test'
import {strict as assert} from 'node:assert'
import {assisted} from '../packages/adapters/model'
import {deliver,idempotency,mailMode} from '../packages/adapters/mail'
import {seed} from '../packages/domain/seed'
import {validateProposal} from '../packages/agent'

test('model failures are manual, tentative commitments never become firm', async()=>{
  const state=seed(),o=state.orders[0]
  const msg={type:'inbound' as const,eventId:'evt',from:state.suppliers[0].email,id:o.id,thread:o.thread,text:'We may deliver 200 units on 21 September.'}
  const timeout=await assisted(state,msg,{async propose(){throw new Error('timeout')}})
  assert.ok(timeout.proposal?.issue)
  const bad=await assisted(state,msg,{async propose(){return {payload:{to:'malicious@example.test'}}}})
  assert.ok(bad.proposal?.issue)
  const firm=await assisted(state,msg,{async propose(){return {payload:{items:[{
    quantity:200,date:'2026-09-21',certainty:'confirmed',quote:msg.text,event:'delivery'}],followUp:null,issue:null}}}})
  assert.ok(validateProposal(msg.text,{orderId:o.id,timezone:'Asia/Kolkata',now:state.now,remaining:500},firm.proposal).issue)
  let calls=0
  await assisted(state,{...msg,from:'stranger@example.test'},{async propose(){calls++;return {payload:null}}})
  assert.equal(calls,0)
})

test('demo cannot select live delivery and logical keys are tenant-scoped', async()=>{
  assert.notEqual(mailMode('demo-id'),'Live')
  const key=idempotency('demo-a','msg-1')
  assert.notEqual(key,idempotency('demo-b','msg-1'))
  const msg={id:'msg-1',orderId:'PO-1',channel:'email' as const,to:'orders@alder.example',version:1,at:seed().now,text:'Test'}
  assert.equal((await deliver(msg,key,'Simulated')).status,'sent')
  assert.equal((await deliver(msg,key,'Live')).status,'failed')
})
