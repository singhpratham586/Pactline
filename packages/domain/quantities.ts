import type {Order} from '../contracts'

export function validDate(day: string) {
  return typeof day === 'string' && /^20\d\d-\d\d-\d\d$/.test(day)
    && Number.isFinite(Date.parse(day)) && new Date(day).toISOString().slice(0, 10) === day
}

export function today(instant: string, timezone = 'Asia/Kolkata'): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    year:'numeric',month:'2-digit',day:'2-digit',timeZone:timezone,
  }).formatToParts(new Date(instant))
  const get = (name: string) => parts.find(p => p.type === name)?.value
  return [get('year'),get('month'),get('day')].join('-')
}

export function addDays(day:string, count:number) {
  if (!validDate(day) || !Number.isInteger(count)) throw new Error('Invalid calendar date.')
  return new Date(Date.parse(day) + count * 86_400_000).toISOString().slice(0,10)
}

export function formatDate(day:string) {
  if (!day) return '—'
  const civil = day.slice(0, 10)
  if (!validDate(civil)) return '—'
  return new Intl.DateTimeFormat('en-GB', {day:'numeric',month:'short',timeZone:'UTC'})
    .format(new Date(civil)).replace('Sept','Sep')
}

export function summarize(order:Order) {
  const {quantity, received, cancelled, needBy} = order
  const remaining = Math.max(0, quantity - received - cancelled)
  // Certainty describes the supplier's wording. Only buyer-accepted deliveries count as promised.
  let confirmed=0, tentative=0, promised=0, accepted=0
  for (const split of order.splits) {
    if (split.event !== 'delivery') continue
    const open = Math.max(0, split.quantity - split.received)
    if (split.certainty === 'tentative') tentative += open
    else {
      confirmed += open
      if (split.accepted) {
        accepted += open
        if (split.date <= needBy) promised += open
      }
    }
  }
  promised = Math.min(remaining, promised)
  return {remaining, received, confirmed, tentative, promised, accepted,
    shortfall: Math.max(0, remaining - promised), inconsistent: confirmed + tentative > remaining}
}

export function priority(order: Order, now: string) {
  if (order.status==='closed') return -1
  const date = Date.parse(today(now))
  const daysToNeed = (Date.parse(order.needBy) - date) / 86_400_000
  const overdue = Math.max(0, (date - Date.parse(order.due))/86_400_000)
  const {shortfall} = summarize(order)
  const urgency = Math.max(0, Math.min(24,14 - daysToNeed))
  return (order.status==='escalated'? 60 : 0)
    + 5 * urgency + 3 * Math.min(14,overdue) + Math.round(20 * shortfall / order.quantity)
    + Math.min(20, Math.round(shortfall/25)) + (order.status==='review'?15:0)
}

