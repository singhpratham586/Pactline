'use client'
import {useEffect, useRef} from 'react'
import {gsap} from 'gsap'
import {ScrollTrigger} from 'gsap/ScrollTrigger'

export function Atmosphere(){
  const halo=useRef<HTMLDivElement>(null)
  const particles=useRef<HTMLCanvasElement>(null)
  useEffect(()=>{
    gsap.registerPlugin(ScrollTrigger)
    const mm=gsap.matchMedia()
    mm.add('(prefers-reduced-motion: no-preference)',()=>{
      const tl=gsap.timeline()
      tl.from('.hero-copy > *',{opacity:.2,y:16,duration:.62,stagger:.065,ease:'power3.out'})
        .from('.glass-order',{y:12,opacity:0,duration:.5},.25)
      gsap.to('.hero-parallax',{yPercent:12,scale:1.04,ease:'none',scrollTrigger:{trigger:'.hero',start:'top top',end:'bottom top',scrub:.65}})
      for(const el of gsap.utils.toArray<HTMLElement>('.reveal')){
        gsap.from(el,{y:28,opacity:0,duration:.72,ease:'power2.out',scrollTrigger:{trigger:el,start:'top 91%',once:true}})
      }
      const c=particles.current!
      const ctx=c.getContext('2d')!
      let width=0,height=0,raf=0,on=false,last=0
      const dots=Array.from({length:64},()=>[Math.random(),Math.random(),Math.random()*6])
      const size=new ResizeObserver(()=>{width=c.width=c.offsetWidth;height=c.height=c.offsetHeight})
      size.observe(c)
      function draw(t:number){
        if(!on)return
        raf=requestAnimationFrame(draw)
        if(t-last<50)return
        last=t
        ctx.clearRect(0,0,width,height)
        const positions=dots.slice(0,Math.ceil(width/28)).map(([a,b,k])=>[a*width+Math.cos(k+t/3800)*24,b*height+Math.sin(k+t/5200)*32])
        for(const [i,[x,y]] of positions.entries()){
          ctx.beginPath();ctx.arc(x,y,1.4,0,Math.PI*2);ctx.fillStyle='rgba(191,238,255,.42)';ctx.fill()
          for(let j=0;j<i;j++){
            const [a,b]=positions[j],d=Math.hypot(x-a,y-b)
            if(d<155){ctx.strokeStyle='rgba(171,222,255,'+(.24*(1-d/155))+')';ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(a,b);ctx.stroke()}
          }
        }
      }
      const watcher=new IntersectionObserver(([entry])=>{on=entry.isIntersecting;cancelAnimationFrame(raf);if(on)raf=requestAnimationFrame(draw)})
      watcher.observe(c)
      return ()=>{watcher.disconnect();size.disconnect();cancelAnimationFrame(raf)}
    })
    mm.add('(pointer:fine) and (hover:hover) and (prefers-reduced-motion:no-preference)',()=>{
      const ring=halo.current!
      const x=gsap.quickTo(ring,'x',{duration:.29,ease:'power3'})
      const y=gsap.quickTo(ring,'y',{duration:.29,ease:'power3'})
      let last:HTMLElement|null=null
      const move=(e:PointerEvent)=>{
        if(e.pointerType!=='mouse')return
        const el=e.target as HTMLElement
        const btn=el.closest<HTMLElement>('.magnetic')
        const show=el.closest('.hero, .network, .final-cta')&&!el.closest('dialog,button,a,select,canvas')&&!e.buttons
        ring.style.opacity=show?'1':'0'
        x(e.clientX);y(e.clientY)
        if(last&&last!==btn)gsap.to(last,{x:0,y:0,duration:.3,overwrite:true})
        last=btn
        if(btn){
          const r=btn.getBoundingClientRect()
          gsap.to(btn,{x:(e.clientX-r.left-r.width/2)*.075,y:(e.clientY-r.top-r.height/2)*.13,duration:.2,overwrite:true})
        }
      }
      const hide=()=>{ring.style.opacity='0'}
      document.addEventListener('pointermove',move)
      document.addEventListener('pointerleave',hide)
      return ()=>{document.removeEventListener('pointermove',move);document.removeEventListener('pointerleave',hide);hide()}
    })
    return ()=>mm.revert()
  },[])
  return <><div ref={halo} className="cursor-ring" aria-hidden/><canvas className="moving-network" ref={particles} aria-hidden/></>
}
