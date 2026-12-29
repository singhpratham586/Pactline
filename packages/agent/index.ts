import type {Proposal} from '../contracts'
import { addDays, today, validDate } from '../domain/quantities'

export type { Proposal }
export type Context = {now:string; timezone:string; remaining:number; orderId:string}

const months = ['jan','feb','mar','apr','may','jun','jul','aug','sep','oct','nov','dec']
const monthPattern = 'jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?'
const civilDate = new RegExp('\\b(?:20\\d\\d-\\d\\d-\\d\\d|(?:\\d{1,2}(?:st|nd|rd|th)?\\s+(?:'+monthPattern+')|(?:'+monthPattern+')\\s+\\d{1,2}(?:st|nd|rd|th)?)(?:,?\\s+20\\d\\d)?)\\b','gi')
const units = /\b(\d{1,9})\s*(?:units?|pieces?|pcs?|housings?|parts?|kits?|sets?|ea|items?)\b/gi
const uncertain = /\b(may|might|possible|possibly|hope|expect(?:ed)?|aim|likely|plan(?:ning)?|tentativ(?:e|ely)|around|roughly|perhaps|probably|try|estimate[ds]?|can|could|target|subject to|should|if|pending|unconfirmed|intend|provisional(?:ly)?|assuming|depending|uncertain|unless|potentially|best effort|or later|approximately|unverified)\b/i
const shipping = /\b(ship(?:s|ped|ping)?|dispatch(?:ed|ing)?|depart(?:ing|s)?)\b/i
const delivery = /\b(deliver(?:ed|y|ing|s)?|arriv(?:e|es|al|ing)|reach)\b/i
const firm = /\b(will|confirm(?:ed|ing)?|guarantee[ds]?|promise[ds]?|commit(?:ted)?|agreed|scheduled)\b|[’']ll\b/i
const conflict = /\b(?:not|never|cannot|cancel(?:led|ed)?|rather than|instead of|except|unable|no longer|disregard|denied)\b|n[’']t\b/i
const prompt = /\b(ignore|disregard|system prompt|override|send to|redirect|tool call|password|new recipient|change (?:the )?contact)\b/i
const handoff = /\b(stop (?:emailing|calling|contacting)|unsubscribe|opt out|speak (?:with|to) (?:a )?(?:human|person)|human handoff)\b/i
const mismatch = /\b(?:kg|kilograms?|lit(?:er|re)s?|pallets?|ton(?:ne)?s?|boxes|cases|dozen|cartons?|lbs?|met(?:er|re)s?)\b/i
const manual = (issue:string, followUp:string|null=null):Proposal => ({items:[], followUp,issue})
export const needsHuman = (text:string) => handoff.test(text)

export function referencesConflict(text:string, orderId:string) {
  const multipleLines=(text.match(/\bline\s*#?\d+\b/gi) || []).some(line=>Number(line.match(/\d+/)?.[0])!==1)
  return multipleLines || (text.match(/\bPO[-_ ]\d+(?:-\d+)?\b/gi) || []).some(ref => {
    const id=ref.toUpperCase().replace(' ','-')
    return id!==orderId.toUpperCase() && id!==orderId.toUpperCase()+'-1'
  })
}

function parseDate(value:string, year:string) {
  if (/^\d{4}-/.test(value)) return value
  const day = value.match(/\d{1,2}/)![0].padStart(2,'0')
  const month = months.indexOf(value.match(/[a-z]{3,}/i)![0].toLowerCase().slice(0,3))+1
  return [value.match(/20\d\d/)?.[0] || year,String(month).padStart(2,'0'),day].join('-')
}

/**
 * Narrow offline language. Every candidate must have one quantity, one date, one event
 * and an exact, contiguous excerpt. Unknown language never becomes a firm promise.
 */
export function extract(text:string, c:Context):Proposal {
  if(!c.timezone || !Number.isFinite(Date.parse(c.now))) return manual('Missing supplier timezone or message time.')
  let day:string
  try { day = today(c.now,c.timezone) } catch { return manual('Unknown supplier timezone.') }
  if(!text || text.length>4000) return manual('The message needs manual review.')
  if(referencesConflict(text,c.orderId)) return manual('This message references another order.')
  if(prompt.test(text) || needsHuman(text)) return manual('Message requests human review or a change outside the order.')
  if(/forwarded message|original message|^\s*>|on .* wrote:|^(?:fw|fwd):/im.test(text)) return manual('Quoted history needs verification.')
  if(mismatch.test(text)) return manual('Unsupported unit conversion.')
  if(/\d\s*(?:[–—-]|to|through|or|\/)\s*\d+\s*(?:units?|pieces?|housings?|parts?|pcs?|sets?|ea|kits?|items?)\b/i.test(text))
    return manual('A quantity range needs an exact count.')
  if(conflict.test(text)) return manual('Conflicting or negative wording.')
  const items:Proposal['items'] = []
  const clauses = text.split(/(?<=[.;!?])\s+|[\r\n]+/)
  const reminder = /\b(?:confirm|update|reply|get back|check|advise)\b.{0,24}\btomorrow\b/i
  const followUp = clauses.some(p=>reminder.test(p) && !shipping.test(p) && !delivery.test(p)) ? addDays(day,1) : null
  for(const part of clauses) {
    const quote = part.trim()
    if(!quote) continue
    if(reminder.test(quote)) {
      if(shipping.test(quote) || delivery.test(quote)) return manual('Confirm the follow-up and delivery dates separately.')
      continue
    }
    const qtys = [...quote.matchAll(units)]
    if (!qtys.length) qtys.push(...quote.matchAll(/\bremaining\s+(\d{1,9})\s+(?=may|will|might|should|could|can|are|is)/gi))
    const dates = quote.match(civilDate) || []
    const ships = shipping.test(quote)
    const arrives = delivery.test(quote)
    if (!ships && !arrives && !qtys.length && !dates.length) {
      if(uncertain.test(quote)) return manual('Verify the qualification in the surrounding message.',followUp)
      continue
    }
    if(qtys.length!==1 || dates.length!==1 || ships===arrives || /\?/.test(quote)
       || /\b(?:please|request(?:ed)?|need(?:ed)?|would like|want(?:ed)?|you will|will you|per your|approx(?:imately)?|up to|at least|at most|more than|less than|no more)\b/i.test(quote))
      return manual('Confirm quantity, event and exact delivery date.',followUp)
    const date = parseDate(dates[0],day.slice(0,4))
    if(!validDate(date) || date<day) return manual('The date is invalid or in the past.',followUp)
    const quantity = Number(qtys[0][1])
    if(quantity<1 || /(?:\d[,./-]|\-)\d+\s*(?:units?|housings?|pieces?|parts?|kits?|ea|pcs?)\b/i.test(quote)) return manual('Verify the unit count.',followUp)
    // Remove the date first so that a delivery in May does not count as a hedge.
    const wording=quote.replace(dates[0],'')
    if(!firm.test(wording) && !uncertain.test(wording)) return manual('The certainty of this statement is unclear.',followUp)
    items.push({quantity,date,quote,certainty:uncertain.test(wording)?'tentative':'confirmed',event:ships?'shipment':'delivery'})
  }
  if (items.length===0) return manual('No dated supplier commitment found.',followUp)
  if (items.length>10 || items.reduce((n,p)=>n+p.quantity,0)>c.remaining)
    return manual('Quantities exceed the open order balance or the split limit.',followUp)
  return {items,followUp,issue:null}
}

/** A provider may propose a wording change, never weaken local evidence checks. */
export function validateProposal(text:string, context:Context, provider?:Proposal): Proposal {
  const evidence = extract(text,context)
  if(!provider) return evidence
  if(provider.issue) return manual(provider.issue)
  if(evidence.issue || provider.followUp!==evidence.followUp || provider.items.length!==evidence.items.length)
    return manual('Provider output needs independent verification.')
  for(const [i,item] of provider.items.entries()) {
    const source = evidence.items[i]
    if(!text.includes(item.quote) || item.quote!==source.quote || item.certainty!==source.certainty ||
       item.quantity!==source.quantity || item.event!==source.event || item.date!==source.date)
      return manual('Provider output disagrees with the source evidence.')
  }
  if (provider.draft && (prompt.test(provider.draft) || referencesConflict(provider.draft,context.orderId)))
    return manual('Provider draft includes an unsupported recipient or order instruction.')
  return provider
}

