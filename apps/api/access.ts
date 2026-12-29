import { createHash, createHmac, randomBytes, randomUUID, timingSafeEqual } from 'node:crypto'
import type { Actor } from '../../packages/contracts'
import { seed } from '../../packages/domain/seed'
import type { Session, Snapshot, Store } from './store'

export class ApiError extends Error {
  constructor(readonly code:number, message:string) { super(message) }
}
export const hash = (token:string) => createHash('sha256').update(token).digest('hex')
const cookie = 'coord_session'
const ttl = 8 * 3600
const demoActor:Actor = {name:'Maya Rao',role:'demo'}
type Identity = {workspace:string; name:string; role:Exclude<Actor['role'],'demo'>; tokenHash:string}
const tenantPattern = /^[a-z0-9][a-z0-9_-]{1,49}$/

export function login(token:unknown):Identity {
  const accounts:Identity[] = JSON.parse(process.env.PACT_MEMBERS || '[]')
  if (!Array.isArray(accounts) || !accounts.length) throw new ApiError(403,'Private sign-in is unconfigured. Open the demo to explore a sample workspace.')
  const input = typeof token==='string' && token.length>=32 ? hash(token) : ''
  for (const member of accounts) {
    if (input && /^[0-9a-f]{64}$/.test(member.tokenHash) && timingSafeEqual(Buffer.from(input),Buffer.from(member.tokenHash))
      && tenantPattern.test(member.workspace) && ['buyer','approver','admin','auditor'].includes(member.role)
      && typeof member.name==='string' && member.name.trim()) return member
  }
  throw new ApiError(401,'Invalid access token.')
}

export function workspace(id:string, isDemo:boolean):Snapshot {
  const state=seed()
  if (!isDemo) state.now=new Date().toISOString()
  return {id, rev:1, expires:isDemo? Date.now()+ttl*1000 : null, data:{state,jobs:[]}}
}

export async function loadSession(db:Store, request:Request) {
  const token=request.headers.get('cookie')?.split(';').map(x=>x.trim()).find(x=>x.startsWith(cookie+'='))?.slice(cookie.length+1)
  const s=token && token.length===64 ? await db.session(hash(token)) : null
  const ws=s ? await db.read(s.workspaceId) : null
  return s && ws ? {s,ws} : null
}

export async function issue(db:Store, request:Request, headers:Headers, ws:Snapshot, actor:Actor=demoActor) {
  const token=randomBytes(32).toString('hex')
  const secure = (process.env.PACT_PUBLIC_ORIGIN || request.url).startsWith('https://')
  const s:Session={id:hash(token),workspaceId:ws.id,actor,expires:ws.expires || Date.now()+ttl*1000}
  await db.grant(s)
  headers.append('Set-Cookie',cookie+'='+token+'; Path=/api; HttpOnly; SameSite=Strict; Max-Age='+ttl+(secure?'; Secure':''))
  return {s,ws}
}

export async function newDemo(db:Store, request:Request, headers:Headers, previousVersion=0) {
  const ws=workspace('demo-'+randomUUID(),true)
  // Prevent an old tab from mutating a just-reset session at the original version.
  ws.data.state.version=Math.max(ws.data.state.version, previousVersion+1)
  await db.expire()
  await db.create(ws)
  return issue(db,request,headers,ws)
}

const attempts=new Map<string,{end:number;count:number}>()
export async function guard(request:Request, path:string) {
  if (request.method!=='POST' && request.method!=='GET') throw new ApiError(405,'Method not allowed.')
  const origin = request.headers.get('origin')
  const current = new URL(request.url)
  const allowed = process.env.PACT_PUBLIC_ORIGIN || current.protocol+'//'+(request.headers.get('host') || current.host)
  if ((origin && origin!==allowed) || request.headers.get('sec-fetch-site')==='cross-site') throw new ApiError(403,'Cross-origin access denied.')
  const now=Date.now()
  const ip=process.env.PACT_TRUST_PROXY==='1' ? request.headers.get('x-real-ip') || 'local' : 'local'
  const key=(path==='login'?'login-':'api-')+ip
  const bucket=attempts.get(key)
  if (!bucket || bucket.end<=now) {
    for (const [k,v] of attempts) if (v.end<=now) attempts.delete(k)
    attempts.set(key,{end:now+60000,count:1})
  } else if (++bucket.count>(path==='login'?12:600)) throw new ApiError(429,'Too many requests. Retry in one minute.')
}

export async function body(request:Request) {
  const max=1024*512
  if (Number(request.headers.get('content-length'))>max) throw new ApiError(413,'Request exceeds 512 KiB.')
  if (!/^application\/json(?:\s*;|$)/i.test(request.headers.get('content-type') || '')) throw new ApiError(415,'Use application/json.')
  const stream=request.body?.getReader()
  if (!stream) throw new ApiError(400,'Missing JSON body.')
  const chunks:Uint8Array[]=[]
  let size=0
  for (;;) {
    const {value,done}=await stream.read()
    if (done) break
    size+=value.byteLength
    if (size>max) { await stream.cancel(); throw new ApiError(413,'Request exceeds 512 KiB.') }
    chunks.push(value)
  }
  const raw=Buffer.concat(chunks).toString('utf8')
  try {
    const data=JSON.parse(raw)
    if (!data || typeof data!=='object' || Array.isArray(data)) throw new Error()
    return {raw,data}
  } catch { throw new ApiError(400,'Expected a JSON object.') }
}

// Private ingress gateway signs the exact UTF-8 body. No workspace selector in the payload.
export function verifyInbound(request:Request, raw:string) {
  const key=process.env.PACT_HOOK_SECRET
  const tenant=process.env.PACT_HOOK_WORKSPACE
  const ts=request.headers.get('x-event-timestamp') || ''
  const signature=request.headers.get('x-event-signature') || ''
  if (!key || key.length<32 || !tenant || !tenantPattern.test(tenant) || !/^\d{10}$/.test(ts)
    || Math.abs(Date.now()/1000-Number(ts))>300 || !/^[a-f0-9]{64}$/.test(signature)
    || !timingSafeEqual(createHmac('sha256',key).update(ts+'.'+raw).digest(),Buffer.from(signature,'hex')))
    throw new ApiError(401,'Inbound request not verified.')
  return 'org-'+tenant
}
