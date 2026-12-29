import {existsSync} from 'node:fs'
import {z} from 'zod'
import {database} from '../apps/api/store'
import {workspace} from '../apps/api/access'
import {seed,supplier} from '../packages/domain/seed'

if (existsSync('.env')) process.loadEnvFile('.env')

async function main() {
  const slug=z.string().regex(/^[a-z0-9][a-z0-9_-]{1,49}$/).parse(process.env.PACT_SEED_WORKSPACE || 'training')
  const ws=workspace('org-'+slug,false)
  if (slug===process.env.PACT_LIVE_WORKSPACE) {
    // Intentionally empty. Real orders arrive only through a trusted buyer import.
    const allowed=(process.env.PACT_ALLOWED_EMAILS || '').split(',').map(x=>x.trim().toLowerCase())
    const contacts=z.array(z.object({
      name:z.string().trim().min(1).max(100),contact:z.string().trim().min(1).max(100),
      email:z.string().email().refine(e=>allowed.includes(e.toLowerCase()) && !/\.(example|invalid|test|localhost)$/i.test(e)),
      timezone:z.string().min(3).max(60)
    }).strict()).min(1).parse(JSON.parse(process.env.PACT_VERIFIED_CONTACTS || '[]'))
    if (new Set(contacts.map(c=>c.name)).size!==contacts.length) throw new Error('Duplicate supplier name.')
    const suppliers=contacts.map(c=>{
      new Intl.DateTimeFormat('en',{timeZone:c.timezone})
      const verified=supplier(c.name,'Unknown',0,0,c.timezone,c.contact,c.email)
      verified.voiceConsent=false
      return verified
    })
    ws.data.state={version:1,now:new Date().toISOString(),orders:[],suppliers,events:[],
      unmatched:[],outbox:[],seen:[],settings:{maxAttempts:2,escalationOwner:'Assembly planning',retentionDays:90}}
  } else ws.data.state=seed()
  const db=database()
  try {console.log(await db.create(ws)?'Workspace created.':'Workspace already exists. Data unchanged.')}
  finally {await db.close()}
}
void main().catch(()=>{console.error('Seed failed. Check storage, tenant slug and verified contact configuration.');process.exitCode=1})
