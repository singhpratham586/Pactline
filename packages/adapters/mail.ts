import type { Outbound } from '../contracts'
import { createHash } from 'node:crypto'

export type MailMode='Live'|'Test'|'Simulated'
export type Result={status:'sent'; receipt:string}|{status:'failed'|'uncertain';detail:string; retryable?:boolean}
export type Mailer=(msg:Outbound,key:string,mode:MailMode)=>Promise<Result>
export function mailMode(tenant:string):MailMode {
  if (tenant.startsWith('org-') && tenant==='org-'+process.env.PACT_LIVE_WORKSPACE
    && process.env.NODE_ENV==='production' && process.env.PACT_MAIL==='resend'
    && process.env.RESEND_API_KEY && process.env.PACT_VERIFIED_FROM && process.env.PACT_ALLOWED_EMAILS) return 'Live'
  return process.env.PACT_MAIL==='mailpit' ? 'Test' : 'Simulated'
}

export const idempotency=(tenant:string,outboxId:string)=>
  createHash('sha256').update(JSON.stringify([tenant,outboxId])).digest('hex')

export async function capture(msg:Outbound,key:string,port=1025):Promise<Result> {
    const subject='Delivery clarification · '+msg.orderId
    const { createTransport }=await import('nodemailer')
    const smtp=createTransport({host:'127.0.0.1',port,secure:false,ignoreTLS:true,
      connectionTimeout:3000,greetingTimeout:3000,socketTimeout:5000,disableFileAccess:true,disableUrlAccess:true})
    try {
      const result=await smtp.sendMail({from:'buyer@procurement.example',to:msg.to,subject,text:msg.text,
        messageId:'<'+key+'@procurement.example>'})
      return {status:'sent',receipt:result.messageId}
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code==='ESOCKET' && (error as NodeJS.ErrnoException).syscall==='connect')
        return {status:'failed',detail:'Local Mailpit SMTP could not be reached.',retryable:true}
      return {status:'uncertain',detail:'Inspect Mailpit for the message before retrying.'}
    }
}

export const deliver:Mailer=async(msg,key,mode)=>{
  if (mode==='Simulated') return {status:'sent',receipt:'simulation-'+key}
  if (msg.channel!=='email') return {status:'failed',detail:'Only email can leave the sandbox.'}
  if (mode==='Test') return capture(msg,key)
  if (process.env.NODE_ENV!=='production' || process.env.PACT_MAIL!=='resend' || !process.env.PACT_LIVE_WORKSPACE)
    return {status:'failed',detail:'Live delivery is disabled.'}
  const subject='Delivery clarification · '+msg.orderId
  const to=msg.to.toLowerCase()
  const allowed=(process.env.PACT_ALLOWED_EMAILS || '').split(',').map(v=>v.trim().toLowerCase())
  if (!allowed.includes(to) || !/^[^\s,;<>@]+@[^\s,;<>@]+\.[a-z]{2,}$/i.test(to)
      || /\.(example|invalid|test|localhost)$/.test(to) || !process.env.RESEND_API_KEY || !process.env.PACT_VERIFIED_FROM)
    return {status:'failed',detail:'Live delivery requires a verified, explicitly allow-listed address.'}
  try {
    const res=await fetch('https://api.resend.com/emails',{
      method:'POST',signal:AbortSignal.timeout(8000),redirect:'error',
      headers:{'Content-Type':'application/json',Authorization:'Bearer '+process.env.RESEND_API_KEY,'Idempotency-Key':key},
      body:JSON.stringify({from:process.env.PACT_VERIFIED_FROM,to:[to],subject,text:msg.text})
    })
    if (res.ok) {
      const {id}=await res.json()
      if (typeof id==='string' && id) return {status:'sent',receipt:id}
    }
    if ([400,401,403,422,429].includes(res.status))
      return {status:'failed',detail:'The mail provider declined the request ('+res.status+').',retryable:res.status===429}
  } catch { /* A timeout may follow provider acceptance. Retry would risk sending twice. */ }
  return {status:'uncertain',detail:'Delivery outcome unknown. Check provider logs before any new approval.'}
}
