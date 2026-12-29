import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('../', import.meta.url))
const web = fileURLToPath(new URL('../apps/web/', import.meta.url))
function prisma(args, env = process.env) {
  execFileSync(process.execPath, ['node_modules/prisma/build/index.js', ...args, '--schema', 'infra/schema.prisma'],
    { cwd: root, stdio: 'inherit', env })
}
prisma(['generate'])
// The production database is isolated from branches. Migrations use the direct
// Neon endpoint. Requests keep the pooled endpoint from the Vercel secret.
if (process.env.VERCEL_ENV === 'production') {
  if (process.env.PACT_STORAGE !== 'postgres' || !process.env.DATABASE_URL) {
    throw new Error('Configure the production PostgreSQL connection before release.')
  }
  const direct = new URL(process.env.DATABASE_URL)
  if (direct.hostname.endsWith('.neon.tech')) direct.hostname = direct.hostname.replace('-pooler.', '.')
  prisma(['migrate', 'deploy'], { ...process.env, DATABASE_URL: direct.href })
}
execFileSync(process.execPath, [fileURLToPath(new URL('../node_modules/next/dist/bin/next', import.meta.url)), 'build'],
  { cwd: web, stdio: 'inherit' })
