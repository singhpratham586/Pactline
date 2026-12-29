/** All civil dates are YYYY-MM-DD. Event instants are ISO UTC. */
export type Role = 'demo' | 'buyer' | 'approver' | 'admin' | 'auditor'
export type Actor = {name: string; role: Role}
export type Channel = 'email' | 'voice' | 'meeting' | 'document'
export type Scenario = 'late' | 'partial' | 'ambiguous' | 'none' | 'changed' | 'duplicate'
export type Status = 'review' | 'clarify' | 'waiting' | 'escalated' | 'monitoring' | 'closed' | 'manual'
export type Supplier = {
  name: string; contact: string; email: string; verified: boolean
  timezone: string; quietStart: number; quietEnd: number; voiceConsent: boolean
  preferred: Channel; optedOut: boolean; city: string; lat: number; lon: number
}
export type Message = {
  id: string; text: string; at: string; direction: 'inbound' | 'outbound'
  channel: Channel; from: string; thread: string
}
export type Split = {
  id: string; quantity: number; date: string; certainty: 'confirmed' | 'tentative'
  accepted: boolean; quote: string; messageId: string; received: number
  lineId: string; unit: 'ea'; event: 'delivery' | 'shipment'; timezone: string
}
export type Receipt = {
  id: string; quantity: number; at: string; actor: string; lineId: string
  allocations: {splitId:string;quantity:number}[]
}
export type Approval = {
  version: number; at: string; actor: string; action: 'accept'|'approve'|'reject'|'close'|'meeting'|'correct'|'erp'
  text: string; to?: string; evidence?: string
}
export type OrderInput = {
  id: string; supplier: string; item: string; quantity: number; due: string; needBy: string; owner: string
}
export type Order = OrderInput & {
  version: number; lineId: string; thread: string; received: number; cancelled: number
  status: Status; reason: string; nextAction: string; deadline: string | null
  splits: Split[]; revisions: Split[][]; messages: Message[]; receipts: Receipt[]
  draft: string; approvals: Approval[]; attempts: number; followUp: string | null
  meeting: string | null; erpVersion: number; erpReceived: number
}
export type AuditEvent = {
  id: string; orderId: string; at: string; actor: string; action: string; detail: string
  outcome: 'success'|'failed'|'skipped'; evidence: string; runId: string
}
export type Outbound = {
  id: string; orderId: string; to: string; text: string; at: string; channel: 'email'|'meeting'; version: number
}
export type Settings = { maxAttempts: number; escalationOwner: string; retentionDays: number }
export type Proposal = {
  items: Pick<Split,'quantity'|'date'|'certainty'|'quote'|'event'>[]
  followUp: string|null; issue:string|null; draft?: string
}
export type State = {
  version: number; now: string; orders: Order[]; suppliers: Supplier[]; events: AuditEvent[]
  unmatched: Message[]; settings: Settings; outbox: Outbound[]; seen: string[]
}
export type Command =
  | {type:'accept'|'approve'|'erpConflict';id:string}
  | {type:'edit';id:string;text:string}
  | {type:'reject'|'close';id:string;reason:string}
  | {type:'simulate';id:string;scenario:Scenario}
  | {type:'receipt';id:string;quantity:number;splitId?:string}
  | {type:'correct';id:string;quantity:number;date:string;certainty:'confirmed'|'tentative';quote:string;messageId:string}
  | {type:'advance';days:number}
  | {type:'import';rows:OrderInput[]}
  | {type:'link';id:string;messageId:string}
  | {type:'transcript';id:string;text:string;channel:'voice'|'meeting'}
  | {type:'meeting';id:string;at:string}
  | {type:'erp';id:string;version:number}
  | {type:'settings';settings:Settings}
  | {type:'contact';name:string;voiceConsent:boolean;optedOut:boolean}
  | {type:'tick';now:string}
  | {type:'inbound';eventId:string;from:string;thread:string;text:string;id:string;proposal?:Proposal}

