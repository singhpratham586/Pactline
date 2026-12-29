import { z } from 'zod'
import type { Command, Role } from './index'

const label = z.string().trim().min(1).max(100).regex(/^[^\r\n\t\u0000]+$/)
const quantity = z.number().int().positive().max(1_000_000_000)
const day = z.string().regex(/^20\d{2}-\d\d-\d\d$/).refine(d => Number.isFinite(Date.parse(d))
  && new Date(d).toISOString().slice(0,10)===d, 'Enter a valid calendar date')
const id = z.string().trim().regex(/^[A-Z0-9][A-Z0-9._-]{1,39}$/i, 'Use a short order number without spaces')
const text = z.string().min(1).max(4000).refine(v => !!v.trim(), 'Text is required')
const reason = z.string().trim().min(1).max(500)
const certainty = z.enum(['confirmed','tentative'])
const item = z.object({quantity,date:day,certainty,quote:text,event:z.enum(['delivery','shipment'])}).strict()
const draft = z.string().trim().min(1).max(2000)
const instant = z.string().datetime()
export const orderSchema = z.object({
  id,supplier:label,item:label,quantity,due:day,needBy:day,owner:label,
}).strict()

export const commandSchema = z.discriminatedUnion('type',[
  z.object({type:z.literal('accept'),id}).strict(),
  z.object({type:z.literal('approve'),id}).strict(),
  z.object({type:z.literal('erpConflict'),id}).strict(),
  z.object({type:z.literal('edit'),id,text:draft}).strict(),
  z.object({type:z.literal('reject'),id,reason}).strict(),
  z.object({type:z.literal('close'),id,reason}).strict(),
  z.object({type:z.literal('simulate'),id,scenario:z.enum(['late','partial','ambiguous','none','changed','duplicate'])}).strict(),
  z.object({type:z.literal('receipt'),id,quantity,splitId:label.optional()}).strict(),
  z.object({type:z.literal('correct'),id,quantity,date:day,certainty,quote:text,messageId:label}).strict(),
  z.object({type:z.literal('advance'),days:z.number().int().min(1).max(365)}).strict(),
  z.object({type:z.literal('import'),rows:z.array(orderSchema).min(1).max(500)}).strict(),
  z.object({type:z.literal('link'),id,messageId:label}).strict(),
  z.object({type:z.literal('transcript'),id,text,channel:z.enum(['voice','meeting'])}).strict(),
  z.object({type:z.literal('meeting'),id,at:instant}).strict(),
  z.object({type:z.literal('erp'),id,version:z.number().int().positive()}).strict(),
  z.object({type:z.literal('settings'),settings:z.object({
    maxAttempts:z.number().int().min(1).max(5),escalationOwner:label,retentionDays:z.number().int().min(1).max(3650)
  }).strict()}).strict(),
  z.object({type:z.literal('contact'),name:label,voiceConsent:z.boolean(),optedOut:z.boolean()}).strict(),
  z.object({type:z.literal('tick'),now:instant}).strict(),
  z.object({type:z.literal('inbound'),eventId:label,from:z.string().email().max(254),thread:label,text,id,
    proposal:z.object({items:z.array(item).max(10),followUp:day.nullable(),issue:reason.nullable(),draft:draft.optional()}).strict().optional()
  }).strict()
])

export function parseCommand(input:unknown):Command {
  const result = commandSchema.safeParse(input)
  if (!result.success) {
    const first = result.error.issues[0]
    throw new Error('Invalid '+(first.path.join('.') || 'command')+' — '+first.message)
  }
  return result.data
}

/** API callers must separately authenticate internal worker and provider requests. */
export function can(role:Role, type:Command['type']):boolean {
  if (type==='inbound' || type==='tick') return false
  if (role==='demo') return true
  if (['simulate','advance','transcript','erpConflict'].includes(type)) return false
  if (role==='admin') return true
  if (role==='approver') return ['accept','approve','reject','edit','close','meeting'].includes(type)
  return role==='buyer' && ['accept','edit','receipt','correct','import','link','erp'].includes(type)
}

