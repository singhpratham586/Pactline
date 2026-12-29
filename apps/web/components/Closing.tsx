import { Boxes, ArrowUp, FileSpreadsheet, Mail, Phone, Video, PlugZap, Sparkles } from 'lucide-react'
import {Brand} from './Brand'
import {DemoLink} from './Hero'
import {brand} from '../../../packages/ui/brand'
const connections=[
  {icon:FileSpreadsheet,title:'CSV import',detail:'Map order columns and check each row before saving.',status:'Available'},
  {icon:Mail,title:'Supplier email',detail:'Approve a draft and simulate a reply in the same order thread.',status:'Simulated'},
  {icon:Phone,title:'Voice calls',detail:'Run a test call and review its transcript.',status:'Simulated'},
  {icon:Video,title:'Meetings',detail:'Choose a time and export a calendar file locally.',status:'Simulated'},
  {icon:Boxes,title:'ERP',detail:'Compare receipt versions and review conflicts before syncing.',status:'Simulated'},
  {icon:Sparkles,title:'AI extraction',detail:'The demo uses local rules to identify quantities and dates.',status:'Local rules'}
]
export function Closing(){
  return <>
    <section className="band integrations" id="integrations">
      <div className="reveal"><div className="eyebrow"><PlugZap size={18}/> Integrations</div><h2>Inside the demo.</h2>
        <p>Try a complete order with sample data. No email, call or meeting invitation leaves the demo.</p></div>
      <div className="integration-lines">{connections.map(({icon:Icon,title,detail,status})=>
        <div className="integration-row" key={title}>
          <Icon size={24} strokeWidth={1.5}/><div><h3>{title}</h3><p>{detail}</p></div><span>{status}</span>
        </div>)}</div>
    </section>
    <section className="band final-cta">
      <div className="reveal"><div className="eyebrow"><span className="signal"/> {brand.name} demo</div><h2>Review your first<br/>supplier reply.</h2><DemoLink/></div>
    </section>
    <footer className="overview-footer">
      <a href="#top"><Brand/></a><a href="#top">Back to top <ArrowUp size={16}/></a>
    </footer>
  </>
}
