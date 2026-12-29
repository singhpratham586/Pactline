import { mkdirSync } from 'node:fs'
import { basename, dirname, resolve } from 'node:path'
import type { Actor, State } from '../../packages/contracts'

export type Delivery = {
  id: string; orderId: string; mode: 'Test' | 'Live' | 'Simulated'
  status: 'pending' | 'sending' | 'sent' | 'failed' | 'uncertain' | 'skipped'
  attempts: number; detail: string; next: number; receipt?: string; payloadHash: string
}
export type Attachment = {
  id:string; name:string; size:number; orderId:string; messageId:string; text:string
}
export type Snapshot = {
  id: string; rev: number; expires: number | null
  data: { state: State; jobs: Delivery[]; attachments?: Attachment[] }
}
export type Session = { id: string; workspaceId: string; expires: number; actor: Actor }

/** Optimistic compare and swap. Reducers never hold a DB transaction across provider calls. */
export interface Store {
  create(ws: Snapshot): Promise<boolean>
  read(id: string): Promise<Snapshot | null>
  save(ws: Snapshot): Promise<boolean>
  scan(): Promise<Snapshot[]>
  session(id: string): Promise<Session | null>
  grant(s: Session): Promise<void>
  revoke(id: string): Promise<void>
  forget(id: string): Promise<void>
  expire(): Promise<void>
  ready(): Promise<void>
  close(): Promise<void>
}

type WorkspaceRow = Omit<Snapshot,'data'> & {data:string}
type SessionRow = Omit<Session,'actor'> & {actor:string}
const parse = (row?:WorkspaceRow): Snapshot|null => row ? {...row, data:JSON.parse(row.data)} : null
const decode = (row?:SessionRow): Session|null => row ? {...row, actor:JSON.parse(row.actor)} : null

// Keep the optional native database and queue clients outside the Next.js client bundle.
export function runtimeModule(id:string) {
  return process.getBuiltinModule('node:module').createRequire(resolve(process.cwd(), 'package.json'))(id)
}

export function sqlite(path:string): Store {
  if (path !== ':memory:') mkdirSync(dirname(path), {recursive:true, mode:0o700})
  const { DatabaseSync } = runtimeModule('node:sqlite')
  const db = new DatabaseSync(path)
  db.exec(`
    PRAGMA busy_timeout=5000;
    PRAGMA journal_mode=WAL;
    PRAGMA foreign_keys=ON;
    CREATE TABLE IF NOT EXISTS workspace (
      id TEXT PRIMARY KEY, rev INTEGER NOT NULL, expires INTEGER,
      data TEXT NOT NULL CHECK(json_valid(data))
    );
    CREATE INDEX IF NOT EXISTS workspace_expiry ON workspace(expires);
    CREATE TABLE IF NOT EXISTS session (
      id TEXT PRIMARY KEY, workspaceId TEXT NOT NULL REFERENCES workspace(id) ON DELETE CASCADE,
      expires INTEGER NOT NULL, actor TEXT NOT NULL CHECK(json_valid(actor))
    );
    CREATE INDEX IF NOT EXISTS session_expiry ON session(expires);
  `)
  return {
    async create(w) {
      return db.prepare('INSERT OR IGNORE INTO workspace VALUES(?,?,?,?)')
        .run(w.id,w.rev,w.expires,JSON.stringify(w.data)).changes===1
    },
    async read(id) {
      return parse(db.prepare('SELECT * FROM workspace WHERE id=? AND (expires IS NULL OR expires>?)').get(id,Date.now()))
    },
    async save(w) {
      return db.prepare('UPDATE workspace SET data=?,rev=rev+1 WHERE id=? AND rev=? AND (expires IS NULL OR expires>?)')
        .run(JSON.stringify(w.data),w.id,w.rev,Date.now()).changes===1
    },
    async scan() {
      return db.prepare('SELECT * FROM workspace WHERE expires IS NULL OR expires>?').all(Date.now()).map(parse)
    },
    async session(id) {
      return decode(db.prepare('SELECT * FROM session WHERE id=? AND expires>?').get(id,Date.now()))
    },
    async grant(s) {
      db.prepare('INSERT INTO session VALUES(?,?,?,?)').run(s.id,s.workspaceId,s.expires,JSON.stringify(s.actor))
    },
    async revoke(id) { db.prepare('DELETE FROM session WHERE id=?').run(id) },
    async forget(id) { db.prepare('DELETE FROM workspace WHERE id=? AND expires IS NOT NULL').run(id) },
    async expire() {
      db.prepare('DELETE FROM session WHERE expires<=?').run(Date.now())
      db.prepare('DELETE FROM workspace WHERE expires<=?').run(Date.now())
    },
    async ready() { db.prepare('SELECT rev FROM workspace LIMIT 1').get() },
    async close() { db.close() }
  }
}

export function postgres(): Store {
  // Keep the package reference visible to the serverless function tracer.
  const { PrismaClient } = require('@prisma/client')
  const db = new PrismaClient()
  const active = () => ({ OR: [{expires: null}, {expires:{gt:Date.now()}}] })
  return {
    async create(w) { return (await db.workspace.createMany({data:[w],skipDuplicates:true})).count===1 },
    async read(id) { return db.workspace.findFirst({where:{id,...active()}}) },
    async save(w) {
      return (await db.workspace.updateMany({
        where:{id:w.id, rev:w.rev,...active()}, data:{data:JSON.parse(JSON.stringify(w.data)),rev:{increment:1}}
      })).count===1
    },
    async scan() { return db.workspace.findMany({where:active()}) },
    async session(id) { return db.session.findFirst({where:{id,expires:{gt:Date.now()}}}) },
    async grant(s) { await db.session.create({data:s}) },
    async revoke(id) { await db.session.deleteMany({where:{id}}) },
    async forget(id) { await db.workspace.deleteMany({where:{id,expires:{not:null}}}) },
    async expire() {
      await db.session.deleteMany({where:{expires:{lte:Date.now()}}})
      await db.workspace.deleteMany({where:{expires:{lte:Date.now()}}})
    },
    async ready() { await db.workspace.findFirst({select:{rev:true}}) },
    async close() { await db.$disconnect() }
  }
}

const globals = globalThis as typeof globalThis & { coordinationStore?:Store }
export function database() {
  const root=basename(process.cwd())==='web' ? resolve('../..') : process.cwd()
  return globals.coordinationStore ??= process.env.PACT_STORAGE==='postgres'
    ? postgres() : sqlite(resolve(root,process.env.PACT_DB || '.pactline/demo.sqlite'))
}
