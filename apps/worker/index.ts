import { Queue, Worker, type Job } from 'bullmq'
import { database } from '../api/store'
import { jobKey, reconcile, wake, type Wake } from './scheduler'
import { existsSync } from 'node:fs'

if (existsSync('.env')) process.loadEnvFile('.env')

async function main() {
  const db=database()
  await db.ready()
  const url=process.env.REDIS_URL, name='coordination-wakes'
  const connection={url,maxRetriesPerRequest:null}
  const queue=url?new Queue<Wake>(name,{connection}):null
  const worker=url?new Worker<Wake>(name,async(job:Job<Wake>)=>wake(db,job.data),{connection,concurrency:4}):null
  queue?.on('error',()=>console.error('Scheduling backend unavailable.'))
  worker?.on('error',()=>console.error('Worker connection unavailable.'))
  worker?.on('failed',job=>console.error('Wake failed',job?.id))
  const scheduled=new Set<string>()
  async function sync() {
    if(!queue) return reconcile(db)
    const active=new Set<string>()
    await reconcile(db,async job=>{
      const id=jobKey(job)
      active.add(id)
      await queue.add('wake',job,{jobId:id,delay:Math.max(0,job.at-Date.now()),attempts:3,
        backoff:{type:'exponential',delay:1000},removeOnComplete:true,removeOnFail:500})
      scheduled.add(id)
    })
    for(const id of scheduled) if(!active.has(id)) {
      if (await queue.getJobState(id)==='delayed') await queue.remove(id)
      scheduled.delete(id)
    }
  }
  let stopping=false
  const stop=()=>{stopping=true}
  process.once('SIGINT',stop)
  process.once('SIGTERM',stop)
  console.log('Scheduling mode',queue?'BullMQ':'direct scan')
  while (!stopping) {
    try {await sync()} catch {console.error('Reconciliation paused. Retrying in 5 seconds.')}
    if (process.argv.includes('--once')) break
    await new Promise(resolve=>setTimeout(resolve,5000))
  }
  await worker?.close()
  await queue?.close()
  await db.close()
}

void main().catch(()=>{console.error('Worker startup failed. Check storage and queue settings.');process.exitCode=1})
