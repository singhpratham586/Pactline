'use client'
import {Suspense} from 'react'
import {usePathname} from 'next/navigation'
import {motion,MotionConfig} from 'framer-motion'
import Workspace from '../../../workspace'
export default function AppPage() {
  const path = usePathname()
  return <MotionConfig reducedMotion="user">
    <motion.div key={path} initial={{opacity:0.8,y:4}} animate={{opacity:1,y:0}} transition={{duration:.19}}>
      <Suspense fallback={<p role="status" className="p-8">Loading workspace…</p>}><Workspace/></Suspense>
    </motion.div>
  </MotionConfig>
}
