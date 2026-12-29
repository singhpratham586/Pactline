import type {Actor, Command, Order, Receipt, State} from '../contracts'
import {can,parseCommand} from '../contracts/validate'
import {referencesConflict} from '../agent'
import {accept,correct,ingest,receive,scenario} from './evidence'
import {newOrder,supplier} from './seed'
import {summarize,today} from './quantities'
import {advanceTo,approveDraft,audit,checkContact,contactFor,draftFollowUp,
  inWorkingHours,manualReview,monitor,queueApproved,recordDecision,requireThat} from './workflow'

function closeCase(o:Order,reason:string) {
  o.status='closed'
  o.reason=reason
  o.nextAction='View history'
  o.deadline=null
  o.followUp=null
  o.draft=''
}

function receipt(s:State,o:Order,c:Extract<Command,{type:'receipt'}>,actor:Actor) {
  const {quantity,splitId}=c
  requireThat(quantity<=summarize(o).remaining,'Receipt exceeds the outstanding balance.')
  const record:Receipt={id:'receipt-'+s.version,quantity,lineId:o.lineId,actor:actor.name,at:s.now,allocations:[]}
  // Allocate to the named delivery, otherwise accepted deliveries first, earliest due first.
  const possible=o.splits.filter(p=>p.event==='delivery' && p.received<p.quantity && (!splitId || splitId===p.id))
    .sort((a,b)=>Number(b.accepted)-Number(a.accepted) || a.date.localeCompare(b.date))
  if(splitId) requireThat(possible[0] && possible[0].quantity-possible[0].received>=quantity,'Receipt exceeds the selected delivery balance.')
  let left=quantity
  for(const split of possible) {
    const applied=Math.min(left,split.quantity-split.received)
    record.allocations.push({splitId:split.id,quantity:applied})
    split.received+=applied
    left-=applied
    if(!left) break
  }
  o.receipts.push(record)
  o.received+=quantity
  audit(s,actor.name,o.id,'Receipt recorded',quantity+' units received against '+o.lineId+'.',record.id)
  const {remaining,shortfall}=summarize(o)
  if(!remaining) {
    closeCase(o,'All units received')
    audit(s,actor.name,o.id,'Case resolved','All '+o.received+' units received.',record.id)
  } else if(!shortfall && o.status!=='closed') {
    monitor(s,o)
  } else if(o.status==='clarify' || o.status==='review') {
    o.draft=o.status==='review' ? '' : draftFollowUp(o)
    o.reason=remaining+' units outstanding. Recheck the delivery plan.'
  } else if(o.status==='escalated') {
    o.reason=shortfall+' units still at risk for assembly. Confirm coverage with '+o.owner+'.'
  }
}

function applyOrderCommand(s:State,c:Extract<Command,{id:string}>,actor:Actor) {
  const o=s.orders.find(o=>o.id===c.id)
  requireThat(o,'Order not found in this workspace.')
  const supplier=contactFor(s,o)
  requireThat(o.status!=='closed' || ['receipt','erp','erpConflict'].includes(c.type),'This case is closed.')
  switch(c.type) {
    case 'accept': accept(s,o,actor); break
    case 'approve': approveDraft(s,o,actor); break
    case 'simulate':
      scenario(s,o,c.scenario)
      if(c.scenario==='duplicate' || c.scenario==='none') return
      break
    case 'edit':
      requireThat(['review','clarify','manual','escalated'].includes(o.status),'This draft can no longer be edited.')
      requireThat(!referencesConflict(c.text,o.id),'Review the purchase order number before sending.')
      o.draft=c.text
      if(o.status!=='review') {
        o.status='clarify'
        o.nextAction='Approve follow-up'
        o.deadline=today(s.now)
      }
      audit(s,actor.name,o.id,'Draft edited','Approval required for the new version.')
      break
    case 'reject':
      requireThat(o.status==='review' || o.status==='clarify','This decision is no longer open.')
      recordDecision(s,o,actor,'reject',c.reason,o.messages.at(-1)?.id)
      manualReview(o,c.reason)
      audit(s,actor.name,o.id,'Proposal rejected',c.reason)
      break
    case 'close':
      recordDecision(s,o,actor,'close',c.reason)
      closeCase(o,c.reason)
      audit(s,actor.name,o.id,'Case closed by buyer',c.reason)
      break
    case 'receipt': receipt(s,o,c,actor); break
    case 'correct': correct(s,o,c,actor); break
    case 'link': {
      const message=s.unmatched.find(m=>m.id===c.messageId)
      requireThat(message,'Reply was already linked or is unavailable.')
      requireThat(supplier.verified && supplier.email.toLowerCase()===message.from.toLowerCase(),
        'Select an order for the verified sender.')
      s.unmatched=s.unmatched.filter(m=>m.id!==c.messageId)
      audit(s,actor.name,o.id,'Conversation linked','Buyer confirmed the order link.',message.id)
      receive(s,o,message)
      break
    }
    case 'transcript': {
      checkContact(supplier)
      if(c.channel==='voice') {
        requireThat(supplier.voiceConsent && inWorkingHours(supplier,s.now),'Voice requires consent and a call during business hours.')
        const calls=o.messages.filter(m=>m.channel==='voice' && today(m.at)===today(s.now)).length
        requireThat(calls<s.settings.maxAttempts,'Daily call limit reached.')
      } else requireThat(o.meeting,'Approve a meeting before recording its transcript.')
      receive(s,o,{id:'transcript-'+s.version,text:c.text,at:s.now,direction:'inbound',channel:c.channel,
        from:supplier.email,thread:o.thread})
      break
    }
    case 'meeting': {
      const delta=Date.parse(c.at)-Date.parse(s.now)
      requireThat(delta>0 && delta<=90*86_400_000,'Select a future meeting within 90 days.')
      requireThat(inWorkingHours(supplier,c.at),'Select a time within supplier business hours.')
      requireThat(!o.meeting || o.meeting!==c.at,'This meeting was already approved.')
      queueApproved(s,o,actor,'meeting','Delivery review for '+o.id+' at '+c.at+' · '+supplier.timezone)
      o.meeting=c.at
      break
    }
    case 'erpConflict':
      o.erpVersion++
      audit(s,'ERP simulator',o.id,'External revision','Simulated ERP advanced to version '+o.erpVersion+'.')
      break
    case 'erp':
      requireThat(c.version===o.erpVersion,'ERP version conflict. Refresh and review the new revision.')
      requireThat(o.erpReceived!==o.received,'The ERP already has this receipt balance.')
      recordDecision(s,o,actor,'erp',o.received+' units received at ERP revision '+o.erpVersion)
      o.erpReceived=o.received
      o.erpVersion++
      audit(s,actor.name,o.id,'ERP update acknowledged','Recorded '+o.erpReceived+' units at revision '+o.erpVersion+'.','erp-'+o.erpVersion)
      break
  }
  o.version++
}

/** The API conditionally persists the new snapshot and pending deliveries in one transaction. */
export function reduce(state: State,input:Command,actor:Actor):State {
  const c=parseCommand(input)
  const internal=c.type==='inbound' || c.type==='tick'
  requireThat(internal ? actor.role==='admin' : can(actor.role,c.type),'Permission denied for this action.')
  const s:State=structuredClone(state)
  s.version++
  switch(c.type) {
    case 'advance': advanceTo(s,new Date(Date.parse(s.now)+c.days*86_400_000).toISOString(),actor); break
    case 'tick': advanceTo(s,c.now,actor); break
    case 'inbound': ingest(s,c); break
    case 'settings':
      s.settings=c.settings
      audit(s,actor.name,'','Settings changed','Follow-up limit '+c.settings.maxAttempts+'. Escalate to '+c.settings.escalationOwner+'.')
      break
    case 'contact': {
      const contact=s.suppliers.find(item=>item.name===c.name)
      requireThat(contact,'Unknown supplier.')
      contact.voiceConsent=c.voiceConsent
      contact.optedOut=c.optedOut
      for(const o of s.orders.filter(o=>o.supplier===c.name)) o.version++
      audit(s,actor.name,'','Contact preferences updated',c.name)
      break
    }
    case 'import': {
      const ids=new Set(s.orders.map(o=>o.id.toUpperCase()))
      let added=0
      for(const row of c.rows) {
        if(ids.has(row.id.toUpperCase())) continue
        ids.add(row.id.toUpperCase())
        if(!s.suppliers.some(v=>v.name===row.supplier)) s.suppliers.push(supplier(row.supplier))
        const o=newOrder(row)
        s.orders.push(o)
        audit(s,actor.name,row.id,'Order imported','Imported '+row.quantity+' units.','CSV')
        added++
      }
      if(added<c.rows.length) audit(s,actor.name,'','Duplicates skipped',(c.rows.length-added)+' rows already existed.','CSV','skipped')
      break
    }
    default: applyOrderCommand(s,c,actor)
  }
  return s
}

