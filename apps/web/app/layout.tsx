import '@fontsource-variable/geist'
import '../../../packages/ui/tokens.css'
import './global.css'
import {brand} from '../../../packages/ui/brand'
import type { Metadata } from 'next'
export const metadata: Metadata = {
  title:brand.title, description:brand.description, icons:{icon:'/icon.svg'}
}
export default function Layout({children}:{children:React.ReactNode}) {
  return <html lang="en"><body>{children}</body></html>
}
