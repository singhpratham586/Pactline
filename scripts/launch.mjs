import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { setTimeout as delay } from 'node:timers/promises'
const origin='http://127.0.0.1:3100'
const quiet=process.argv.includes('--no-browser')
async function running(){
  try {
    const r=await fetch(origin+'/api/ready',{signal:AbortSignal.timeout(1600)})
    if(!r.ok || (await r.json()).status!=='ready')return false
    const page=await fetch(origin,{signal:AbortSignal.timeout(25000)})
    return page.ok && (await page.text()).includes('id="hero-title"')
  }catch{return false}
}
function show(){
  console.log('Open '+origin+' in your browser.')
  if(!quiet && process.platform==='win32'){
    spawn('explorer.exe',[origin],{stdio:'ignore',windowsHide:true}).on('error',()=>{})
  }
}
if(await running())show()
else {
  const cmd=existsSync('apps/web/.next/BUILD_ID')?'start':'dev'
  const server=spawn(process.execPath,['node_modules/next/dist/bin/next',cmd,'apps/web','-H','127.0.0.1','-p','3100'],{
    stdio:'inherit',env:{...process.env,NEXT_TELEMETRY_DISABLED:'1'}
  })
  server.on('exit',code=>{process.exitCode=code||0})
  let ready=false
  for(let i=0;i<80&&server.exitCode===null;i++){
    await delay(600)
    if(await running()){ready=true;break}
  }
  if(ready){
    console.log('Leave this window open during the demo. Press Ctrl+C to stop.')
    show()
  } else {
    console.error('Could not start the local app. Check port 3100 and the messages above.')
    if(server.exitCode===null)server.kill()
    process.exitCode=1
  }
}
