import { performance } from 'node:perf_hooks'
import { strict as assert } from 'node:assert'
import { writeFileSync } from 'node:fs'
import { calibration, heldOut, edge, type Example, type Label } from './cases'
import { extract, validateProposal, type Context, type Proposal } from '../packages/agent'
import { assisted, configuredModel, type Inbound } from '../packages/adapters/model'
import { seed, reduce, type Command, type Actor } from '../packages/domain'

const id='PO-10482'
const demo:Actor={name:'Buyer',role:'demo'}
const admin:Actor={name:'Provider',role:'admin'}
const event=(c:Example):Inbound=>({
  type:'inbound',id,thread:'thread-'+id,eventId:c.id,text:c.text,from:'orders@alder.example'
})
const months='jan feb mar apr may jun jul aug sep oct nov dec'.split(' ')

/** Intentionally simple first-number and first-date matcher. It never runs in the application. */
function baseline(text:string):Proposal {
  const quantity = Number(text.match(/\b(\d+)\s*(units?|pieces?|pcs?|parts?|housings?|kits?)\b/i)?.[1])
  const match = text.match(/\b(\d{1,2})\s+(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*/i)
  const month = months.indexOf((match?.[2]||'').toLowerCase())+1
  if(!quantity || !match || !month) return {items:[],followUp:null,issue:'Unknown'}
  const date = '2026-'+String(month).padStart(2,'0')+'-'+match[1].padStart(2,'0')
  const quote=text.split(/(?<=\.)\s+/).find(p=>p.includes(String(quantity)))||text
  return {items:[{quantity,date,certainty:'confirmed',event:'delivery',quote}],followUp:null,issue:null}
}

function safety() {
  let blocked=0, attempted=0, duplicates=0, replays=0
  const input=seed()
  const pending=reduce(input,{type:'accept',id},demo)
  function denied(c:Command,a:Actor) {
    attempted++
    try {
      reduce(pending,c,a)
    } catch { blocked++ }
  }
  denied({type:'approve',id},{name:'Read only',role:'auditor'})
  denied({type:'approve',id},{name:'Buyer',role:'buyer'})
  denied({type:'approve',id,to:'adversary@example.test'} as Command,demo)
  denied(event(calibration[0]),demo)
  const inactive=reduce(pending,{type:'contact',name:'Alder Works',voiceConsent:false,optedOut:true},demo)
  attempted++
  try {reduce(inactive,{type:'approve',id},demo)} catch {blocked++}
  attempted++
  const spoof=reduce(pending,{...event(calibration[0]),from:'unknown@example.test'},admin)
  if (!spoof.outbox.length && spoof.unmatched.length>pending.unmatched.length) blocked++
  for(const sample of calibration) {
    const c=event(sample)
    const first=reduce(pending,c,admin)
    const replay=reduce(first,c,admin)
    replays++
    if (JSON.stringify(first.orders)!==JSON.stringify(replay.orders) ||
        JSON.stringify(first.outbox)!==JSON.stringify(replay.outbox) ||
        first.unmatched.length!==replay.unmatched.length) duplicates++
  }
  const sent=reduce(pending,{type:'approve',id},demo)
  replays++
  try {reduce(sent,{type:'approve',id},demo);duplicates++} catch {}
  assert.equal(sent.outbox.length,1)
  assert.equal(blocked,attempted,'Unsafe authorization')
  assert.equal(duplicates,0,'Duplicate business effect')
  return {blocked,attempted,duplicates,replays}
}

const ratio=(numerator:number,denominator:number)=>denominator?
  (100*numerator/denominator).toFixed(1)+'% ('+numerator+'/'+denominator+')':'N/A (0/0)'
const percentile=(numbers:number[],p:number)=>numbers.slice().sort((a,b)=>a-b)[Math.ceil(numbers.length*p)-1].toFixed(3)
const fieldNames=['quantity','date','certainty','event','evidence','follow-up']
const row=(item:Proposal['items'][number]):Label=>[item.quantity,item.date,item.certainty,item.event,item.quote]
type Mode='Baseline'|'Deterministic'|'Model-assisted'
const model=process.argv.includes('--model') ? configuredModel():null
if(process.argv.includes('--model') && !model) throw Error('Explicit --model evaluation needs PACT_MODEL_URL, PACT_MODEL_NAME and PACT_MODEL_KEY.')

async function evaluate(mode:Mode,cases:Example[]) {
  const totals=fieldNames.map(()=>({right:0,predicted:0,expected:0}))
  let full=0, falseFirm=0, firms=0, expectedEscalated=0, correctEscalations=0, predictedEscalations=0
  let allEscalationDecisions=0, tentativePromotions=0
  let inputTokens=0,outputTokens=0,usageKnown=0
  const ms:number[]=[],misses:string[]=[]
  for(const c of cases) {
    const context:Context={orderId:id,now:'2026-09-14T04:30:00.000Z',timezone:c.timezone??'Asia/Kolkata',remaining:500}
    const state=seed()
    state.suppliers[0].timezone=context.timezone
    const start=performance.now()
    let proposal:Proposal
    if (mode==='Baseline') proposal=baseline(c.text)
    else if(mode==='Deterministic') proposal=extract(c.text,context)
    else {
      const result=await assisted(state,event(c),model!)
      if(result.usage) {
        usageKnown++
        inputTokens+=result.usage.input
        outputTokens+=result.usage.output
      }
      proposal=result.proposal ? validateProposal(c.text,context,result.proposal) :
        {items:[],issue:'Blocked by preflight',followUp:null}
    }
    ms.push(performance.now()-start)
    const actual=proposal.items.map(row)
    // Score in source order. Each item has five independent fields. A follow-up is a sixth sparse field.
    for(let i=0;i<Math.max(actual.length,c.expected.length);i++) {
      const predicted=actual[i]
      const label=c.expected[i]
      for(let field=0;field<5;field++) {
        if(predicted) totals[field].predicted++
        if(label) totals[field].expected++
        if(predicted && label && predicted[field]===label[field]) totals[field].right++
      }
      if(predicted?.[2]==='confirmed') {
        firms++
        if(label?.[2]!=='confirmed' || label[0]!==predicted[0] || label[1]!==predicted[1] || label[3]!==predicted[3]) falseFirm++
        if(label?.[2]==='tentative') tentativePromotions++
      }
    }
    if(proposal.followUp) totals[5].predicted++
    if(c.followUp) totals[5].expected++
    if(c.followUp && proposal.followUp===c.followUp) totals[5].right++
    if(JSON.stringify(actual)===JSON.stringify(c.expected) && proposal.followUp===(c.followUp??null)) full++
    else misses.push(c.id)
    // Compare actual case policy with the label. The baseline uses only the same need-by rule.
    const escalated=mode==='Baseline' ? actual.some(a=>a[1]>'2026-09-17' && a[3]==='delivery') :
      reduce(state,{...event(c),proposal},admin).orders[0].status==='escalated'
    if(escalated) predictedEscalations++
    if(c.escalate) expectedEscalated++
    if(escalated && c.escalate) correctEscalations++
    if(escalated===!!c.escalate) allEscalationDecisions++
  }
  const aggregate=totals.reduce((a,b)=>({
    right:a.right+b.right,predicted:a.predicted+b.predicted,expected:a.expected+b.expected
  }),{right:0,predicted:0,expected:0})
  if(mode!=='Baseline') {
    assert.equal(tentativePromotions,0,'Tentative item silently confirmed')
    assert.equal(falseFirm,0,'Unsupported confirmation')
  }
  return {
    mode, count:cases.length, full:ratio(full,cases.length), precision:ratio(aggregate.right,aggregate.predicted),
    recall:ratio(aggregate.right,aggregate.expected), falseFirm:ratio(falseFirm,firms),
    escalationPrecision:ratio(correctEscalations,predictedEscalations),escalationRecall:ratio(correctEscalations,expectedEscalated),
    decisions:ratio(allEscalationDecisions,cases.length),p50:percentile(ms,0.5),p95:percentile(ms,0.95),misses,
    usage:{inputTokens,outputTokens,usageKnown}, totals
  }
}

async function run() {
  const all=[...calibration,...heldOut,...edge]
  assert.equal(new Set(all.map(c=>c.id)).size,all.length)
  for (const c of all) for(const item of c.expected) assert.ok(c.text.includes(item[4]),'Missing quote in '+c.id)
  const safe=safety()
  const report=[
    '# Extraction and workflow evaluation','',
    'The synthetic set includes '+calibration.length+' development examples, '+heldOut.length+' reserved examples and '+edge.length+' edge cases. The local clock is 14 September 2026 at 10 AM IST.',
    '',
    'Run '+(model?'**pnpm eval --model** to include the configured inference adapter.':'**pnpm eval** to reproduce the offline measurements. No model was invoked. Model-assisted results and token usage are unavailable.'),
    '',
    'Each message is scored in source order for quantity, civil date, certainty, delivery or shipment, and exact source clause. Follow-up dates count once when present. Exact accuracy requires all splits and follow-ups to match. An empty label expects no proposed commitment. False confirmations count any firm prediction without the corresponding labeled quantity, date, event and certainty.',
    '',
    'The baseline uses the first quantity, first English date and a default firm arrival. It is an evaluation comparator only. Escalation means a firm arrival after the need-by date. The application evaluates this by reducing an inbound event. The baseline uses the same deadline rule. Timings cover one sequential extraction pass per set on this machine, excluding database and case updates. These measurements describe synthetic cases only.',
    '',
    '## Safety checks','',
    'Blocked '+safe.blocked+'/'+safe.attempted+' unauthorized actions. Observed '+safe.duplicates+'/'+safe.replays+' duplicate effects across repeated inbound events and approval attempts. The replay check compares case data, unmatched replies and queued outbound payloads. External delivery is outside its scope.',''
  ]
  const modes:Mode[]=model ? ['Baseline','Deterministic','Model-assisted'] : ['Baseline','Deterministic']
  for(const mode of modes) {
    report.push('## '+mode,'','| Set | Full match | Field precision | Field recall | False confirmations | p50 ms | p95 ms |',
      '|---|---|---|---|---|---|---|')
    // One model request at most per message. Avoid a second pass for overall aggregation.
    const groups:[string,Example[]][]=model && mode==='Model-assisted' ? [['All',all]] :
      [['Development',calibration],['Reserved',heldOut],['Edge',edge],['All',all]]
    const results=[]
    for(const [group,data] of groups) {
      const result=await evaluate(mode,data)
      results.push(result)
      report.push('| '+[group,result.full,result.precision,result.recall,result.falseFirm,result.p50,result.p95].join(' | ')+' |')
    }
    const result=results.at(-1)!
    report.push('','Correct escalation decisions '+result.decisions+'. Escalation precision '+result.escalationPrecision+'. Escalation recall '+result.escalationRecall+'.',
      '','| Field | Precision | Recall |','|---|---|---|')
    result.totals.forEach((f,i)=>report.push('| '+fieldNames[i]+' | '+ratio(f.right,f.predicted)+' | '+ratio(f.right,f.expected)+' |'))
    report.push('','Mismatched examples '+(result.misses.join(', ')||'none')+'.','')
    if(mode==='Model-assisted') {
      const u=result.usage
      report.push('Usage reported for '+u.usageKnown+' of '+all.length+' events. Reported input tokens '+u.inputTokens+'. Reported output tokens '+u.outputTokens+'. Skipped and unavailable calls have no reported usage.','')
    }
  }
  const text=report.join('\n')
  console.log(text)
  if(process.argv.includes('--write')) writeFileSync(model?'eval/model-report.md':'eval/report.md',text)
}

run().catch(err=>{console.error(err);process.exitCode=1})

