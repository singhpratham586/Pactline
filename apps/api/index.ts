import {randomUUID} from 'node:crypto'
import {can,parseCommand,reduce,type Command} from '../../packages/domain'
import {audit} from '../../packages/domain/workflow'
import {assisted,configuredModel} from '../../packages/adapters/model'
import {mailMode} from '../../packages/adapters/mail'
import {database,type Session,type Snapshot,type Store} from './store'
import {ApiError,body,guard,issue,loadSession,login,newDemo,verifyInbound,workspace} from './access'
import {enqueue,dispatch,replay} from '../worker/outbox'
import {attach,download} from './attachments'

type Context={s:Session;ws:Snapshot}
const stale=()=>new ApiError(409,'This workspace changed. Your action was not applied.')
const denied=()=>new ApiError(403,'This action is unavailable for your role or workspace.')
const invalid=(fn:()=>void)=>{
  try { fn() } catch (err) {throw err instanceof ApiError ? err : new ApiError(422,err instanceof Error?err.message:'Invalid request.')}
}

function present({s,ws}:Context) {
  const isDemo=ws.expires!==null
  const email=mailMode(ws.id)
  const disabled=!!process.env.PACT_LIVE_WORKSPACE && ws.id==='org-'+process.env.PACT_LIVE_WORKSPACE && email!=='Live'
  return {
    ...ws.data.state, workspaceId:ws.id, actorName:s.actor.name, role:s.actor.role, isDemo,
    attachments:(ws.data.attachments || []).map(({id,name,size,orderId,messageId})=>({id,name,size,orderId,messageId})),
    integrationMode:{email:disabled?'Unconfigured':email,voice:'Simulated',model:!isDemo && configuredModel()?'Test':'Deterministic'},
    jobs:ws.data.jobs.map(({id,orderId,status,attempts,detail,mode})=>({id,orderId,status,attempts,detail,mode}))
  }
}

async function inbound(db:Store, request:Request) {
  const {raw,data}=await body(request)
  const tenant=verifyInbound(request,raw)
  if ('type' in data || 'proposal' in data) throw denied()
  let command!:Command
  invalid(()=>{command=parseCommand({...data,type:'inbound'})})
  const ws=await db.read(tenant)
  if (!ws || command.type!=='inbound') throw new ApiError(404,'Workspace unavailable.')
  const duplicate=ws.data.state.seen.includes(command.eventId)
  ws.data.state.now=new Date().toISOString()
  const model=configuredModel()
  if (model && !duplicate) {
    const today=ws.data.state.now.slice(0,10)
    const usageToday=ws.data.state.events.filter(e=>e.at.startsWith(today) && e.action==='Model requested').length
    const result=usageToday<20 ? await assisted(ws.data.state,command,model)
      : {proposal:{items:[],followUp:null,issue:'Daily model limit reached. Review the source manually.'}}
    if (result.proposal) {
      command.proposal=result.proposal
      const usage=result.usage
      const detail=usage?'Tokens reported · '+usage.input+' input, '+usage.output+' output.':'No token counts reported.'
      audit(ws.data.state,'Extraction provider',command.id,'Model requested',detail,command.eventId,
        result.proposal.issue?'failed':'success')
    }
  }
  invalid(()=>{ws.data.state=reduce(ws.data.state,command,{role:'admin',name:'Inbound gateway'})})
  if (!await db.save(ws)) throw stale()
  return {accepted:true,duplicate}
}

async function route(db:Store, request:Request, path:string, headers:Headers) {
  const get=request.method==='GET'
  if (get && path==='ready') {await db.ready();return {status:'ready'}}
  if (!get && path==='inbound') return inbound(db,request)
  const ctx=await loadSession(db,request)
  if (get && path==='state') return present(ctx || await newDemo(db,request,headers))
  if (get && path.startsWith('attachments/')) {
    if (!ctx) throw new ApiError(401,'Session expired.')
    return download(ctx.ws,path.slice('attachments/'.length),headers)
  }
  if (get) throw new ApiError(404,'Unknown endpoint.')
  if (path==='login') {
    const {data}=await body(request)
    const {name,role,workspace:slug}=login(data.token)
    const id='org-'+slug
    if (slug!==process.env.PACT_LIVE_WORKSPACE) await db.create(workspace(id,false))
    const ws=await db.read(id)
    if (!ws) throw denied()
    if (ctx) await db.revoke(ctx.s.id)
    return present(await issue(db,request,headers,ws,{name,role}))
  }
  if (!ctx) throw new ApiError(401,'Session expired. Reload to start another demo.')
  const {s,ws}=ctx
  const expected=request.headers.get('x-workspace-id')
  if (expected && expected!==ws.id) throw stale()
  if (path==='logout' || path==='reset') {
    if (path==='reset' && (s.actor.role!=='demo' || ws.expires===null)) throw denied()
    await db.revoke(s.id)
    if (ws.expires!==null) await db.forget(ws.id)
    return present(await newDemo(db,request,headers,ws.data.state.version))
  }
  const {data}=await body(request)
  if (path==='attachments') {
    if (!['demo','buyer','admin'].includes(s.actor.role)) throw denied()
    if (data.version!==ws.data.state.version) throw stale()
    attach(ws,data,s.actor.name)
    if (!await db.save(ws)) throw stale()
    return present(ctx)
  }
  if (path==='role') {
    if (ws.expires===null || !['demo','auditor'].includes(data.role)) throw denied()
    await db.revoke(s.id)
    return present(await issue(db,request,headers,ws,{name:s.actor.name,role:data.role}))
  }
  if (path!=='command' && path!=='replay') throw new ApiError(404,'Unknown endpoint.')
  if (Object.keys(data).some(k=>!['version',path==='replay'?'id':'command'].includes(k))) throw denied()
  if (!Number.isSafeInteger(data.version) || data.version!==ws.data.state.version) throw stale()
  if (ws.expires===null) ws.data.state.now=new Date().toISOString()
  invalid(()=>{
    if (path==='command') {
      const cmd=parseCommand(data.command)
      if (!can(s.actor.role,cmd.type)) throw denied()
      if (cmd.type==='approve' && process.env.PACT_LIVE_WORKSPACE && ws.id==='org-'+process.env.PACT_LIVE_WORKSPACE && mailMode(ws.id)!=='Live')
        throw new ApiError(403,'The live mail provider is unavailable. Check sender and recipient configuration.')
      ws.data.state=reduce(ws.data.state,cmd,s.actor)
      enqueue(ws)
    } else {
      if (s.actor.role!=='admin' && s.actor.role!=='demo') throw denied()
      replay(ws,data.id,s.actor.name)
    }
  })
  if (!await db.save(ws)) throw stale()
  // Immediate local capture remains convenient without a daemon. Live sends always require a worker.
  const local=ws.data.jobs.find(j=>j.status==='pending' && j.mode==='Test' && j.next<=Date.now())
  if (local) {
    await dispatch(db,ws.id,local.id)
    const latest=await db.read(ws.id)
    if (latest) return present({ws:latest,s})
  }
  return present(ctx)
}

/** Shared by the Next route and the optional Nest process. */
export async function handle(request:Request, store?:Store):Promise<Response> {
  const headers=new Headers({'Cache-Control':'private, no-store','X-Request-Id':randomUUID(),'X-Content-Type-Options':'nosniff'})
  try {
    const path=new URL(request.url).pathname.replace(/^\/api\//,'')
    if (path==='health' && request.method==='GET') return Response.json({status:'ok'},{headers})
    await guard(request,path)
    const value=await route(store || database(),request,path,headers)
    return value instanceof Response ? value : Response.json(value,{headers})
  } catch (err) {
    if (err instanceof ApiError) return Response.json({error:err.message},{status:err.code,headers})
    console.error('Workspace failure',headers.get('X-Request-Id'),err instanceof Error?err.name:'unknown')
    return Response.json({error:'Workspace storage is unavailable. Reload or check service readiness.'},{status:503,headers})
  }
}
