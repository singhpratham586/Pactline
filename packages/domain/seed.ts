import type {Order,OrderInput,State,Supplier} from '../contracts'
import { brand } from '../ui/brand'

export const SAMPLE_REPLY = 'We’ll deliver 300 housings on 16 September. The remaining 200 may arrive on 21 September. I’ll confirm tomorrow.'
export const DEMO_CLOCK = '2026-09-14T04:30:00.000Z'
const original = '2026-09-14T04:28:00.000Z'
export const newOrder = (input: OrderInput): Order => ({
  ...input, version:1, lineId: input.id+'-1', thread:'thread-'+input.id, received:0, cancelled:0,
  status:'clarify', reason:'No delivery date confirmed',nextAction:'Review follow-up',deadline:input.due,
  splits:[], revisions:[], messages:[], receipts:[], approvals:[], attempts:0, followUp:null, meeting:null,
  erpVersion:1, erpReceived:0, draft: `Please confirm the quantity and delivery date for ${input.quantity} ${input.item.toLowerCase()} on ${input.id}.\n\n${brand.signature}`
})

export const SAMPLE_ORDER:Order = {
  ...newOrder({id:'PO-10482', supplier:'Alder Works', item:'Machined housings', quantity:500,
    due:'2026-09-11',needBy:'2026-09-17',owner:'Maya Rao'}),
  status:'review',reason:'Only 300 of 500 units have a firm delivery date. The remaining 200 may arrive after assembly.',
  nextAction:'Review commitment',deadline:'2026-09-14', followUp:'2026-09-15',
  messages: [
    {id:'mail-1',text:'Can you confirm how many housings will arrive by 17 September for PO-10482?', at:'2026-09-11T09:30:00.000Z',
      direction:'outbound',channel:'email',from:'Maya Rao',thread:'thread-PO-10482'},
    {id:'mail-2',text:SAMPLE_REPLY,at:original,direction:'inbound',channel:'email',from:'orders@alder.example',thread:'thread-PO-10482'}
  ],
  splits:[
    {id:'split-1',lineId:'PO-10482-1',unit:'ea',received:0,messageId:'mail-2',timezone:'Asia/Kolkata',event:'delivery',
      quantity:300,date:'2026-09-16',certainty:'confirmed',accepted:false,quote:'We’ll deliver 300 housings on 16 September.'},
    {id:'split-2',lineId:'PO-10482-1',unit:'ea',received:0,messageId:'mail-2',timezone:'Asia/Kolkata',event:'delivery',
      quantity:200,date:'2026-09-21',certainty:'tentative',accepted:false,quote:'The remaining 200 may arrive on 21 September.'}
  ],
  draft:'Hi Arjun, can you confirm whether the remaining 200 housings for PO-10482 can arrive by 17 September? If not, please confirm the earliest delivery date. Thank you.\n\n'+brand.signature
}

export function supplier(name:string, city='Unknown', lat=0, lon=0, timezone='Asia/Kolkata', contact='', email=''):Supplier {
  return {name,contact,email,city,lat,lon,timezone,verified:!!email,quietStart:18,quietEnd:8,
    voiceConsent:name==='Alder Works',preferred:'email',optedOut:false}
}

const suppliers:Supplier[] = [
  supplier('Alder Works','Pune',18.52,73.86,'Asia/Kolkata','Arjun Shah','orders@alder.example'),
  supplier('Koyo Foundry','Osaka',34.69,135.5,'Asia/Tokyo','Sora Abe','sales@koyo.example'),
  supplier('Nordhaven Steel','Hamburg',53.55,9.99,'Europe/Berlin','Eva Braunfeld','desk@nordhaven.example'),
  supplier('Meridian Parts','Singapore',1.35,103.82,'Asia/Singapore','Jun Tan','orders@meridian.example'),
  supplier('Vale Precision','Bristol',51.45,-2.58,'Europe/London','Mia Hill','team@vale.example'),
  supplier('Pinecrest Tools','Chicago',41.88,-87.63,'America/Chicago','Luis Vega','supply@pinecrest.example'),
  supplier('Solis Metals','Monterrey',25.68,-100.31,'America/Monterrey','Inés Cruz','orders@solis.example'),
  supplier('Harbor Circuits','Shanghai',31.23,121.47,'Asia/Shanghai','Chen Li','parts@harbor.example')
]

function additionalOrders(): Order[] {
  const rows: [number,number,string,number,number,number,number?][] = [
    [10476,1,'Retaining rings',120,12,19],[10481,2,'Steel brackets',240,13,20,80],
    [10485,3,'Drive shafts',64,14,22,16],[10479,4,'Bearing kits',90,14,23],
    [10490,5,'Drill sleeves',36,16,24,36],[10491,6,'Aluminium billets',48,16,25,20],
    [10495,7,'Sensor boards',180,17,26,180],[10472,2,'Cast plates',100,12,18,100],
    [10462,5,'Carbide inserts',200,10,18,200],[10463,3,'Pump seals',80,10,20,80],
    [10498,4,'Valve stems',60,18,28],[10499,6,'Copper strips',75,19,29]
  ]
  return rows.map(([num,s,item,quantity,d,n,received=0],idx) => {
    const day = (value:number) => '2026-09-'+value
    const order = newOrder({id:'PO-'+num, supplier:suppliers[s].name,item,quantity,due:day(d),needBy:day(n),
      owner:['Ravi Patel','Maya Rao','Leah Kim'][idx%3]})
    if(received) {
      order.received = order.erpReceived = received
      order.receipts.push({id:'gr-'+num,quantity:received,at:'2026-09-14T03:30:00.000Z',actor:'Ravi Patel',lineId:order.lineId,allocations:[]})
      order.draft = order.draft.replace(String(quantity)+' '+item.toLowerCase(), String(quantity-received)+' '+item.toLowerCase())
    }
    if(received===quantity) {
      Object.assign(order,{status:'closed',reason:'All units received',nextAction:'View history',deadline:null,draft:''})
    } else if (idx===1 || idx===2 || idx===5) {
      const date = day(d+2)
      const msg = `We will deliver ${quantity-received} units on ${d+2} September.`
      const at = '2026-09-14T04:00:00.000Z', messageId = 'message-'+num
      order.messages.push({id:messageId,text:msg,at,direction:'inbound',channel:'email',from:suppliers[s].email,thread:order.thread})
      order.splits.push({id:'split-'+num,quantity:quantity-received,date,certainty:'confirmed',accepted:true,quote:msg,
        lineId:order.lineId,unit:'ea',received:0,messageId,event:'delivery',timezone:suppliers[s].timezone})
      order.approvals.push({version:1,at,actor:order.owner,action:'accept',text:msg,evidence:messageId})
      Object.assign(order,{status:'monitoring',reason:'Awaiting receipt',nextAction:'Record receipt',deadline:date,draft:''})
    }
    return order
  })
}

export function seed(): State {
  return {
    version:1, now:DEMO_CLOCK,orders:[structuredClone(SAMPLE_ORDER), ...additionalOrders()],
    suppliers:structuredClone(suppliers), outbox:[], seen:['mail-2'],
    settings:{maxAttempts:2,escalationOwner:'Leah Kim',retentionDays:90},
    unmatched:[{id:'unlinked-1',text:'We will deliver 120 units on 18 September.',at:'2026-09-14T04:15:00.000Z',
      direction:'inbound',channel:'email',from:suppliers[1].email,thread:'unknown'}],
    events:[
      {id:'event-3',at:DEMO_CLOCK,actor:'Review agent',orderId:'PO-10482',action:'Approval requested',
        detail:'300 units proposed for 16 Sep. Another 200 have no firm commitment.',outcome:'success',evidence:'mail-2',runId:'run-3'},
      {id:'event-2',at:original,actor:'Inbox agent',orderId:'PO-10482',action:'Supplier reply matched',
        detail:'Verified the sender and conversation against the order.',outcome:'success',evidence:'mail-2',runId:'run-2'},
      {id:'event-1',at:'2026-09-14T03:30:00.000Z',actor:'Schedule agent',orderId:'PO-10482',action:'Delivery overdue',
        detail:'500 units due 11 Sep. No goods received.',outcome:'success',evidence:'PO-10482-1',runId:'run-1'},
    ]
  }
}

