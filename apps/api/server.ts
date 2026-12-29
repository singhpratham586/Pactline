import 'reflect-metadata'
import {All,Controller,Module,Req,Res} from '@nestjs/common'
import {NestFactory} from '@nestjs/core'
import type {IncomingMessage,ServerResponse} from 'node:http'
import {Readable} from 'node:stream'
import {handle} from './index'
import {database} from './store'
import {existsSync} from 'node:fs'

if (existsSync('.env')) process.loadEnvFile('.env')

@Controller('api')
class Gateway {
  @All('*path')
  async route(@Req() req:IncomingMessage,@Res() res:ServerResponse) {
    const headers=new Headers()
    for (const [key,value] of Object.entries(req.headers)) {
      if (value) headers.set(key,Array.isArray(value)?value.join(', '):value)
    }
    if (process.env.PACT_TRUST_PROXY!=='1') headers.set('x-real-ip',req.socket.remoteAddress || 'local')
    const target=new URL(req.url || '/api/health','http://localhost')
    const options:RequestInit & {duplex?:string}={headers,method:req.method}
    if (req.method!=='GET' && req.method!=='HEAD') {
      options.body=Readable.toWeb(req) as ReadableStream<Uint8Array>
      options.duplex='half'
    }
    const result=await handle(new Request(target,options))
    result.headers.forEach((value,key)=>res.setHeader(key,value))
    res.writeHead(result.status)
    res.end(Buffer.from(await result.arrayBuffer()))
  }
}
@Module({controllers:[Gateway]})
class ProcurementApi {}

async function main(){
  const api=await NestFactory.create(ProcurementApi,{bodyParser:false})
  await database().ready()
  await api.listen(Number(process.env.PORT || 3101),process.env.PACT_BIND || '127.0.0.1')
  for(const sig of ['SIGINT','SIGTERM']) process.once(sig,async()=>{await api.close();await database().close()})
}
void main().catch(()=>{console.error('API startup failed. Check the database and bind address.');process.exitCode=1})
