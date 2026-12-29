import type {Actor, Approval, AuditEvent, Order, State, Supplier} from '../contracts'
import {addDays,formatDate,summarize,today} from './quantities'
import {brand} from '../ui/brand'

export function requireThat(condition:unknown, reason:string):asserts condition {
  if (!condition) throw new Error(reason)
}

export function audit(s:State, actor:string, orderId:string, action:string, detail:string,
  evidence='', outcome:AuditEvent['outcome']='success') {
  s.events.unshift({
    id:'event-'+(s.events.length+1), orderId,at:s.now,actor,action,detail,evidence,outcome,
    runId:'run-v'+s.version
  })
}

export function recordDecision(s:State,o:Order,actor:Actor,action:Approval['action'],text:string,evidence?:string,to?:string) {
  o.approvals.push({actor:actor.name,version:o.version,at:s.now,action,text,evidence,to})
}

export function contactFor(s:State,o:Order) {
  const supplier = s.suppliers.find(supplier => supplier.name===o.supplier)
  requireThat(supplier,'No matching supplier record.')
  return supplier
}

export function checkContact(supplier:Supplier) {
  requireThat(supplier.verified && supplier.email,'A verified supplier contact is required.')
  requireThat(!supplier.optedOut,'This contact has opted out. Review with the buyer.')
}

export function inWorkingHours(supplier:Supplier,instant:string) {
  const hour = Number(new Intl.DateTimeFormat('en-GB',{timeZone:supplier.timezone,hour:'2-digit',hourCycle:'h23'}).format(new Date(instant)))
  return hour>=supplier.quietEnd && hour<supplier.quietStart
}

export function manualReview(o:Order, reason:string) {
  o.status='manual'
  o.reason=reason
  o.nextAction='Review evidence'
  o.deadline=null
  o.draft=''
}

export function draftFollowUp(o:Order) {
  const {remaining,accepted,shortfall}=summarize(o)
  const unresolved = Math.max(remaining - accepted,0) || shortfall || remaining
  return `Please confirm whether the remaining ${unresolved} units on ${o.id} can arrive by ${formatDate(o.needBy)}. If not, what is the earliest confirmed delivery date?\n\n${brand.signature}`
}

export function escalate(s:State,o:Order,reason:string,evidence='') {
  o.status='escalated'
  o.reason=reason
  o.owner=s.settings.escalationOwner
  o.deadline=today(s.now)
  o.nextAction='Review with assembly planning'
  o.draft=''
  audit(s,'Planning agent',o.id,'Escalated to '+o.owner,reason,evidence)
}

export function scheduleReview(s:State,o:Order,reason:string) {
  if(o.attempts>=s.settings.maxAttempts) {
    escalate(s,o,'Follow-up limit reached. '+reason)
    return
  }
  o.status='clarify'
  o.reason=reason
  o.nextAction='Approve follow-up'
  o.deadline=today(s.now)
  o.draft ||= draftFollowUp(o)
}

export function monitor(s:State,o:Order) {
  const next = o.splits.filter(p=>p.accepted && p.received<p.quantity).map(p=>p.date).sort()[0]
  o.status='monitoring'
  o.reason='Confirmed delivery covers the remaining units. Awaiting receipts.'
  o.nextAction='Record receipt'
  o.deadline=next || o.needBy
  o.draft=''
  if(o.deadline<today(s.now)) escalate(s,o,'A confirmed delivery is past due. Verify the receipt or contact the supplier.')
}

/** Never auto-send a reminder. A wake-up can only ask a buyer to review a fresh draft. */
export function advanceTo(s:State,now:string,actor:Actor) {
  requireThat(Date.parse(now)>=Date.parse(s.now),'The workflow clock cannot move backwards.')
  s.now=now
  const day=today(now)
  audit(s,actor.name,'','Clock advanced',day)
  for(const o of s.orders) {
    if(o.status==='closed' || !o.deadline) continue
    if(o.status==='waiting' && o.deadline<=day) {
      const contact = contactFor(s,o)
      if(contact.optedOut || !contact.verified) {
        manualReview(o,'Contact is unavailable. Ask the buyer for guidance.')
        audit(s,'Schedule agent',o.id,'Reminder suppressed',o.reason,'','skipped')
      } else if(day>=o.needBy && summarize(o).shortfall>0) {
        escalate(s,o,'Assembly deadline reached with an unresolved shortage.')
      } else {
        scheduleReview(s,o,'No reply by '+formatDate(o.deadline)+'.')
        if(o.status as string === 'clarify') audit(s,'Schedule agent',o.id,'Reminder proposed',o.reason)
      }
      o.version++
    } else if(o.status==='monitoring' && o.deadline<day) {
      escalate(s,o,'A confirmed delivery is overdue. Check receipts before following up.')
      o.version++
    } else if ((o.status==='clarify' || o.status==='review') && o.needBy<=day && summarize(o).shortfall>0) {
      escalate(s,o,'Assembly deadline reached with an unresolved shortage.')
      o.version++
    }
  }
}

export function queueApproved(s:State,o:Order,actor:Actor,kind:'email'|'meeting',text:string) {
  const supplier = contactFor(s,o)
  checkContact(supplier)
  const evidence = o.messages.filter(m=>m.direction==='inbound').at(-1)?.id
  const id = o.id+'-'+kind+'-v'+o.version
  requireThat(!s.outbox.some(job=>job.id===id),'An approved job already exists for this version.')
  recordDecision(s,o,actor,kind==='email'?'approve':'meeting',text,evidence,supplier.email)
  s.outbox.push({id,orderId:o.id,to:supplier.email,text,at:s.now,channel:kind,version:o.version})
  o.messages.push({id,text,at:s.now,direction:'outbound',channel:kind,from:actor.name,thread:o.thread})
  audit(s,actor.name,o.id,kind==='email'?'Follow-up approved':'Meeting approved',
    'Version '+o.version+' for '+supplier.email+'.',id)
}

export function approveDraft(s:State,o:Order,actor:Actor) {
  requireThat(o.status==='clarify' && o.draft.trim(),'There is no draft awaiting approval.')
  requireThat(o.attempts<s.settings.maxAttempts,'The follow-up limit has been reached.')
  const supplier=contactFor(s,o)
  checkContact(supplier)
  requireThat(inWorkingHours(supplier,s.now),'This contact is outside working hours. Try again during the supplier’s business day.')
  queueApproved(s,o,actor,'email',o.draft)
  o.attempts++
  o.status='waiting'
  o.reason='Clarification approved. Waiting for the supplier.'
  o.nextAction='Check for reply'
  const day=today(s.now,supplier.timezone)
  o.deadline=o.followUp && o.followUp>day ? o.followUp : addDays(day,1)
  o.draft=''
  audit(s,'Schedule agent',o.id,'Reply check scheduled','Check by '+formatDate(o.deadline)+'.',o.messages.at(-1)?.id)
}

