import {randomUUID} from 'node:crypto'
import {z} from 'zod'
import {audit} from '../../packages/domain/workflow'
import type {Snapshot} from './store'
import {ApiError} from './access'

const upload=z.object({
  orderId:z.string().min(1).max(40),messageId:z.string().min(1).max(128),version:z.number().int(),
  name:z.string().regex(/^[a-zA-Z0-9][a-zA-Z0-9 _.-]{0,95}\.txt$/i),
  text:z.string().min(1).max(65536).refine(v=>!/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f\ufffd]/.test(v))
}).strict()

/** Inert text only. Attachments never enter model prompts or supplier messages. */
export function attach(ws:Snapshot,input:unknown,actor:string) {
  const parsed=upload.safeParse(input)
  if (!parsed.success) throw new ApiError(422,'Use a UTF-8 .txt file with a simple filename, up to 64 KiB.')
  const {name,text,orderId,messageId}=parsed.data
  const {state}=ws.data,files=ws.data.attachments ??= []
  if (!state.orders.find(o=>o.id===orderId)?.messages.some(m=>m.id===messageId))
    throw new ApiError(404,'Thread message not found.')
  const size=Buffer.byteLength(text)
  if (size>65536 || files.length>=32 || files.reduce((n,f)=>n+f.size,0)+size>1048576)
    throw new ApiError(413,'Attachment limit reached. Up to 64 KiB per file and 1 MiB or 32 files per workspace.')
  const id=randomUUID()
  files.push({id,name,text,size,orderId,messageId})
  state.version++
  if (ws.expires===null) state.now=new Date().toISOString()
  audit(state,actor,orderId,'Document attached',name+' · '+size+' bytes',messageId)
}

export function download(ws:Snapshot,id:string,headers:Headers) {
  const attachment=ws.data.attachments?.find(a=>a.id===id)
  if (!attachment) throw new ApiError(404,'Attachment not found.')
  headers.set('Content-Type','text/plain; charset=utf-8')
  headers.set('Content-Security-Policy',"default-src 'none'; sandbox")
  headers.set('Content-Disposition','attachment; filename="'+attachment.name+'"')
  return new Response(attachment.text,{headers})
}
