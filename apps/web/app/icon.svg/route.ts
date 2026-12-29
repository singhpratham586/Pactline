import {brand} from '../../../../packages/ui/brand'
export const dynamic='force-static'
export function GET() {
  return new Response(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="-5 -5 44 42"><rect x="-5" y="-5" width="44" height="42" fill="#041c36" rx="9"/>${brand.mark.map(d=>`<path d="${d}" fill="#d1fb61"/>`).join('')}</svg>`, {headers:{'Content-Type':'image/svg+xml'}})
}
