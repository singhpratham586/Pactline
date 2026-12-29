'use client'
import Link from 'next/link'
import { useState, useEffect, useRef } from 'react'
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUpRight, Menu, Play, X } from 'lucide-react'
import { Atmosphere } from './Atmosphere'
import { Brand } from './Brand'
import { OrderSample } from './OrderSample'
import { brand } from '../../../packages/ui/brand'
import { motion,AnimatePresence } from 'framer-motion'
const photos = [
  {image:'ocean',alt:'Container ship crossing the open sea'},
  {image:'air',alt:'Cargo jet flying above the ocean'},
  {image:'road',alt:'Freight truck on a forest highway'}
]
const menuLinks = [['How it works','#workflow'],['Supplier network','#network'],['Integrations','#integrations']]
export function DemoLink() {
  return <Link className="pill primary magnetic" href={brand.links.demo}>Open live demo <ArrowUpRight size={20}/></Link>
}
export function Hero() {
  const [mobile,toggle]=useState(false)
  const [slide,change]=useState(0)
  const navRef=useRef<HTMLButtonElement>(null)
  const [ready,setReady]=useState(false)
  useEffect(()=>{
    const id=setTimeout(()=>setReady(true),1000)
    const escape=(e:KeyboardEvent)=>{if(e.key==='Escape'&&mobile){toggle(false);navRef.current?.focus()}}
    window.addEventListener('keydown',escape)
    return ()=>{clearTimeout(id);window.removeEventListener('keydown',escape)}
  },[mobile])
  return <section className="hero" id="top" aria-labelledby="hero-title">
    <div className="photo-frame">
      <div className="hero-parallax">
        {photos.map((p,i)=>(i===0||ready||slide===i)&&<img key={p.image} className={'scenic '+(i===slide?'current':'')} src={'/'+p.image+'.webp'} alt={p.alt} fetchPriority={i===0?'high':'low'} aria-hidden={i!==slide}/>)}
      </div>
    </div>
    <div className="shade"/>
    <Atmosphere/>
    <header className="masthead">
      <a href="#top" aria-label={brand.name+' home'}><Brand/></a>
      <nav aria-label="Main">{menuLinks.map(([label,url])=><a key={label} href={url}>{label}</a>)}</nav>
      <div className="mast-actions">
        <Link className="signin" href={brand.links.signIn}>Sign in</Link>
        <Link className="pill light magnetic" href={brand.links.demo}>Open demo <ArrowUpRight size={17}/></Link>
        <button className="menu-btn" ref={navRef} aria-label="Navigation menu" aria-expanded={mobile} onClick={()=>toggle(!mobile)}>{mobile?<X/>:<Menu/>}</button>
      </div>
      <AnimatePresence>{mobile&&<motion.nav aria-label="Mobile" className="mobile-nav" initial={{opacity:0,y:-6}} animate={{opacity:1,y:0}} exit={{opacity:0,y:-6}}>
        {[...menuLinks,['Sign in',brand.links.signIn]].map(([label,url])=><Link href={url} key={label} onClick={()=>toggle(false)}>{label}<ArrowUpRight size={18}/></Link>)}
      </motion.nav>}</AnimatePresence>
    </header>
    <div className="hero-copy">
      <div className="eyebrow"><span className="signal"/>{brand.descriptor}</div>
      <h1 id="hero-title">Know what your<br/>suppliers can<br/>deliver<span>.</span></h1>
      <p>{brand.name} follows up on overdue purchase orders, finds delivery promises in supplier replies, and flags shortages before they disrupt production.</p>
      <div className="hero-buttons">
        <DemoLink/>
        <a className="pill secondary magnetic" href="#workflow"><Play fill="currentColor" strokeWidth={1.5} size={15}/> See how it works</a>
      </div>
    </div>
    <OrderSample/>
    <div className="hero-base">
      <a href="#workflow" className="explore"><span><ArrowDown size={17}/></span>Scroll to explore</a>
      <div className="scene-picker" role="group" aria-label="Freight scenes">
        <span className="sr-label" aria-live="polite">{photos[slide].alt}</span>
        <span className="slide-index">0{slide+1}</span>
        <span className="slide-line"><span style={{width:(100*(slide+1)/photos.length)+'%'}}/></span>
        <span className="slide-count">03</span>
        <button className="round magnetic" aria-label="Previous scene" onClick={()=>change((slide+photos.length-1)%photos.length)}><ArrowLeft size={18}/></button>
        <button className="round magnetic" aria-label="Next scene" onClick={()=>change((slide+1)%photos.length)}><ArrowRight size={18}/></button>
      </div>
    </div>
  </section>
}
