import { brand } from '../../../packages/ui/brand'
export function Brand() {
  return <span className="identity"><svg viewBox="0 0 34 32" fill="currentColor" aria-hidden>{brand.mark.map(d=><path key={d} d={d}/>)}</svg>{brand.name}</span>
}
