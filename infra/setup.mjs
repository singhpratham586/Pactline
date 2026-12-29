import {spawnSync} from 'node:child_process'
import {existsSync} from 'node:fs'

const [major,minor]=process.versions.node.split('.').map(Number)
if (major<22 || (major===22 && minor<16)) throw new Error('Use Node 22.16 or newer.')
if (existsSync('.env')) process.loadEnvFile('.env')
function run(command,...args) {
  const result=spawnSync(command,args,{stdio:'inherit',shell:command==='pnpm' && process.platform==='win32'})
  if (result.error || result.status!==0) throw new Error(command+' failed. Check the output above.')
}
if (!process.argv.includes('--installed')) run('pnpm','install','--frozen-lockfile')
if (process.argv.includes('--services')) {
  if (process.env.PACT_STORAGE!=='postgres' || !process.env.DATABASE_URL?.startsWith('postgresql://procurement:local-development-only@127.0.0.1:5432/procurement'))
    throw new Error('Set the local PostgreSQL example URL and PACT_STORAGE=postgres in .env before starting bundled services.')
  run('docker','compose','-f','infra/compose.yaml','up','-d','--wait')
  run(process.execPath,'node_modules/prisma/build/index.js','generate','--schema','infra/schema.prisma')
  run(process.execPath,'node_modules/prisma/build/index.js','migrate','deploy','--schema','infra/schema.prisma')
}
run(process.execPath,'--import','tsx','infra/seed.ts')
console.log('Ready. Run pnpm dev to open the web application.')
