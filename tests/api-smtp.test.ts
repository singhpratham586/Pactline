import {createServer,type AddressInfo} from 'node:net'
import {test} from 'node:test'
import {strict as assert} from 'node:assert'
import {capture,idempotency} from '../packages/adapters/mail'

test('SMTP capture sends one message to loopback with the approved address, body and stable Message-ID',async()=>{
  const messages:string[]=[],recipients:string[]=[]
  const server=createServer(socket=>{
    socket.write('220 local test capture\r\n')
    let buffer='',receiving=false
    socket.setEncoding('utf8')
    socket.on('data',chunk=>{
      buffer+=chunk
      if (receiving) {
        if (!buffer.endsWith('\r\n.\r\n')) return
        messages.push(buffer)
        buffer=''
        receiving=false
        socket.write('250 accepted\r\n')
        return
      }
      while(buffer.includes('\r\n')){
        const index=buffer.indexOf('\r\n'), line=buffer.slice(0,index)
        buffer=buffer.slice(index+2)
        if (line.startsWith('RCPT TO:')) recipients.push(line)
        if(line==='QUIT') socket.end('221 done\r\n')
        else if(line==='DATA') {receiving=true;socket.write('354 start message\r\n')}
        else socket.write('250 ok\r\n')
      }
    })
  })
  await new Promise<void>((resolve,reject)=>{server.on('error',reject);server.listen(0,'127.0.0.1',resolve)})
  try {
    const key=idempotency('demo-test','msg-1')
    const result=await capture({id:'msg-1',orderId:'PO-10482',to:'orders@alder.example',text:'Can 200 units arrive on time?',
      at:'2026-09-14T04:30:00Z',channel:'email',version:2},key,(server.address() as AddressInfo).port)
    assert.equal(result.status,'sent')
    assert.equal(messages.length,1)
    assert.deepEqual(recipients,['RCPT TO:<orders@alder.example>'])
    assert.ok(messages[0].includes('Can 200 units arrive on time?'))
    assert.ok(messages[0].includes('<'+key+'@procurement.example>'))
  } finally {server.close()}
})
