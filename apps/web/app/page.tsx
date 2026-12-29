import {Globe} from '../components/Globe'
import {Workflow} from '../components/Workflow'
import {Closing} from '../components/Closing'
import { Hero } from '../components/Hero'
import './overview.css'
import './sections.css'
export default function Overview() {
  return <main className="overview"><Hero/><Workflow/><Globe/><Closing/></main>
}
