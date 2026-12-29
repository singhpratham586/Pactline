import type { Actor, Command, Message, Order, Proposal, Scenario, State, Split } from '../contracts'
import { extract, needsHuman, referencesConflict, validateProposal } from '../agent'
import { brand } from '../ui/brand'
import { addDays, formatDate, summarize, today } from './quantities'
import { audit, contactFor, escalate, manualReview, monitor, recordDecision,
  requireThat, scheduleReview } from './workflow'

export function receive(s:State,o:Order,msg:Message,provider?:Proposal) {
  if(o.status==='closed') {
    audit(s,'Inbox agent',o.id,'Reply skipped','The case is already closed.',msg.id,'skipped')
    return
  }
  o.messages.push(msg)
  const supplier=contactFor(s,o)
  const context={now:msg.at,timezone:supplier.timezone,remaining:summarize(o).remaining,orderId:o.id}
  const result=validateProposal(msg.text,context,provider)
  audit(s,'Inbox agent',o.id,'Reply matched','Verified '+msg.channel+' evidence linked to '+o.lineId+'.',msg.id)
  if(needsHuman(msg.text)) supplier.optedOut=true
  o.followUp=result.followUp
  if(result.issue) {
    manualReview(o,result.issue)
    audit(s,'Review agent',o.id,'Manual review needed',result.issue,msg.id,'failed')
    return
  }
  const proposed:Split[]=result.items.map((item,index)=>({
    ...item,id:'split-v'+s.version+'-'+index,messageId:msg.id,lineId:o.lineId,unit:'ea',
    timezone:supplier.timezone,accepted:false,received:0
  }))
  o.revisions.push(structuredClone(o.splits))
  const keep = o.splits.filter(p=>p.accepted || p.received>0)
  const acceptedOpen=keep.reduce((n,p)=>n+p.quantity-p.received,0)
  const newTotal=proposed.reduce((n,p)=>n+p.quantity,0)
  if(acceptedOpen+newTotal>context.remaining) {
    // Keep accepted evidence and surface the conflicting proposal in a separate revision.
    o.revisions.push(proposed)
    manualReview(o,'New quantities conflict with existing commitments. Review the earlier version.')
    audit(s,'Review agent',o.id,'Conflicting revision',o.reason,msg.id,'failed')
    return
  }
  o.splits=[...keep,...proposed]
  o.draft=result.draft ? result.draft+'\n\n'+brand.signature : ''
  const late = proposed.find(p=>p.certainty==='confirmed' && p.event==='delivery' && p.date>o.needBy)
  if(late) {
    escalate(s,o,`${late.quantity} units confirmed for ${formatDate(late.date)}, after assembly on ${formatDate(o.needBy)}. ${summarize(o).shortfall} still at risk.`,msg.id)
  } else if(proposed.some(p=>p.certainty==='confirmed' && p.event==='delivery')) {
    o.status='review'
    o.reason='A supplier commitment needs buyer approval.'
    o.deadline=today(s.now)
    o.nextAction='Review commitment'
    audit(s,'Review agent',o.id,'Commitment proposed',o.reason,msg.id)
  } else {
    scheduleReview(s,o,'No firm arrival date. Confirm the delivery terms.')
    audit(s,'Review agent',o.id,'Clarification needed',o.reason,msg.id)
  }
}

export function ingest(s:State,c:Extract<Command,{type:'inbound'}>) {
  if(s.seen.includes(c.eventId)) {
    audit(s,'Inbox agent',c.id,'Duplicate ignored','This provider event was already processed.',c.eventId,'skipped')
    return
  }
  s.seen.push(c.eventId)
  const o=s.orders.find(o=>o.id===c.id)
  const supplier=o && contactFor(s,o)
  const msg:Message={id:'in-'+s.version,text:c.text,at:s.now,direction:'inbound',channel:'email',from:c.from.toLowerCase(),thread:c.thread}
  if(!o || !supplier?.verified || supplier.email.toLowerCase()!==c.from.toLowerCase()
      || o.thread!==c.thread || referencesConflict(c.text,c.id)) {
    s.unmatched.push(msg)
    audit(s,'Inbox agent',o?.id || '','Unmatched reply','Verify contact, conversation and purchase order.',msg.id,'skipped')
    return
  }
  receive(s,o,msg,c.proposal)
  o.version++
}

export function scenario(s:State,o:Order,choice:Scenario) {
  const supplier=contactFor(s,o)
  requireThat(supplier.verified,'Simulations need a verified supplier.')
  if(choice==='duplicate') {
    const original=o.messages.filter(m=>m.direction==='inbound').at(-1)
    requireThat(original,'No reply to replay.')
    audit(s,'Inbox agent',o.id,'Duplicate ignored','This event has already been processed.',original.id,'skipped')
    return
  }
  if(choice==='none') {
    requireThat(o.status==='waiting','Approve a follow-up before simulating no response.')
    audit(s,'Schedule agent',o.id,'No reply','Advance the demo clock to '+formatDate(o.deadline!)+' to check the deadline.','','skipped')
    return
  }
  const {remaining,accepted}=summarize(o)
  const n=remaining-accepted || remaining
  const date=(d:string)=>formatDate(d)+' '+d.slice(0,4)
  const text={
    late:`We confirm delivery of the remaining ${n} units on ${date(addDays(o.needBy,4))}.`,
    partial:`We will deliver ${Math.max(1,Math.floor(n/2))} units on ${date(o.needBy)}. I’ll confirm tomorrow.`,
    ambiguous:`The remaining ${n} units should arrive sometime next week.`,
    changed:`We will deliver ${remaining} units on ${date(addDays(o.needBy,2))}.`
  }[choice]
  receive(s,o,{id:'sim-'+s.version,text,at:s.now,direction:'inbound',channel:'email',from:supplier.email,thread:o.thread})
}

export function accept(s:State,o:Order,actor:Actor) {
  requireThat(o.status==='review' || o.status==='escalated','This proposal is no longer open.')
  const proposed=o.splits.filter(p=>!p.accepted && p.certainty==='confirmed' && p.event==='delivery' && p.quantity>p.received)
  requireThat(proposed.length && !summarize(o).inconsistent,'No valid confirmed delivery is awaiting approval.')
  const contact=contactFor(s,o)
  requireThat(contact.verified,'Verify the supplier before accepting a delivery.')
  for (const item of proposed) {
    const source=o.messages.find(m=>m.id===item.messageId && m.direction==='inbound' && m.from.toLowerCase()===contact.email.toLowerCase())
    requireThat(source && source.text.includes(item.quote),'The commitment is missing verified source evidence.')
    item.accepted=true
  }
  const text=proposed.map(p=>p.quantity+' units on '+p.date+' — '+p.quote).join('\n')
  recordDecision(s,o,actor,'accept',text,proposed.map(p=>p.messageId).join(','))
  audit(s,actor.name,o.id,'Commitment accepted',text,proposed[0].messageId)
  const stats=summarize(o)
  if(!stats.shortfall) monitor(s,o)
  else if(proposed.some(p=>p.date>o.needBy)) escalate(s,o,`${stats.shortfall} units confirmed after the assembly deadline.`,proposed[0].messageId)
  else scheduleReview(s,o,`${stats.shortfall} units still need confirmation by ${formatDate(o.needBy)}.`)
}

export function correct(s:State,o:Order,c:Extract<Command,{type:'correct'}>,actor:Actor) {
  const contact=contactFor(s,o)
  const msg=o.messages.find(m=>m.id===c.messageId && m.direction==='inbound' && m.from.toLowerCase()===contact.email.toLowerCase())
  requireThat(contact.verified && msg && msg.text.includes(c.quote),'Select an exact quote from a verified reply.')
  // An excerpt alone can omit qualifiers. Recheck the full message as received before
  // allowing a buyer to select the exact supported clause or downgrade its certainty.
  const terms=extract(msg.text,{now:msg.at,timezone:contact.timezone,remaining:o.quantity,orderId:o.id})
  const supported=terms.items.find(i=>i.quantity===c.quantity && i.date===c.date && i.event==='delivery' && i.quote===c.quote)
  requireThat(supported && (c.certainty==='tentative' || supported.certainty==='confirmed'),
    'The quote must support this quantity, delivery date and certainty.')
  const kept=o.splits.filter(p=>p.accepted || p.received || (p.messageId===msg.id && p.quote!==c.quote))
  requireThat(kept.reduce((n,p)=>n+p.quantity-p.received,0)+c.quantity<=summarize(o).remaining,'Corrected quantity exceeds open units.')
  o.revisions.push(structuredClone(o.splits))
  o.splits=[...kept,{...supported,certainty:c.certainty,id:'correction-'+s.version,lineId:o.lineId,unit:'ea',received:0,
    accepted:false,timezone:contact.timezone,messageId:msg.id}]
  recordDecision(s,o,actor,'correct',c.quote,msg.id)
  audit(s,actor.name,o.id,'Evidence corrected',c.quote,msg.id)
  o.status='review'
  o.reason='Corrected evidence needs review.'
  o.nextAction='Review commitment'
  o.deadline=today(s.now)
  o.draft=''
  if(!o.splits.some(p=>p.certainty==='confirmed' && !p.accepted)) scheduleReview(s,o,'Confirm the tentative delivery.')
}

