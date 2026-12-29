'use client'
import {useEffect, useRef, useState} from 'react'
import { ChevronDown, Globe2, MapPin, Pause, Play, RotateCcw } from 'lucide-react'
import { seed,formatDate } from '../../../packages/domain'
const {suppliers,orders}=seed()
type Point = [number,number,number]
const rad=Math.PI/180
const xyz=(lon:number,lat:number):Point=>[Math.cos(lat*rad)*Math.sin(lon*rad),Math.sin(lat*rad),Math.cos(lat*rad)*Math.cos(lon*rad)]
const hub=xyz(77.59,12.97)
const markers=suppliers.map(s=>xyz(s.lon,s.lat))
// Interpolate along the shorter great-circle path, with a radial lift over the surface.
const curves=markers.map(p=>{
  const angle=Math.acos(Math.max(-1,Math.min(1,p.reduce((sum,n,i)=>sum+n*hub[i],0))))
  return Array.from({length:81},(_,j)=>{
    const t=j/80, lift=(1+Math.sin(t*Math.PI)*(.055+angle*.078))/Math.sin(angle)
    return p.map((v,i)=>lift*(v*Math.sin((1-t)*angle)+hub[i]*Math.sin(t*angle))) as Point
  })
})
const graticules=[
  ...Array.from({length:12},(_,i)=>Array.from({length:91},(_,j)=>xyz(i*30,j*2-90))),
  ...Array.from({length:7},(_,i)=>Array.from({length:181},(_,j)=>xyz(j*2,i*20-60)))
]
export function Globe() {
  const canvas=useRef<HTMLCanvasElement>(null)
  const [index,select]=useState(0)
  const [paused,pause]=useState(false)
  const frozen=useRef(false)
  const target=useRef<number|null>(64)
  const selected=useRef(0)
  const supplier=suppliers[index]
  const order=orders.find(o=>o.supplier===supplier.name)!
  function focus(i:number) {
    select(i)
    selected.current=i
    target.current=suppliers[i].lon-10
  }
  useEffect(()=>{
    const c=canvas.current!
    const ctx=c.getContext('2d')!
    const reduced=matchMedia('(prefers-reduced-motion:reduce)')
    if(reduced.matches){pause(true);frozen.current=true}
    let raf=0,width=0,height=0,rotation=64,tilt=23,dragging=false,px=0,py=0,visible=false,prev=0,elapsed=0,dirty=true
    let points:Point[]=[]
    const controller=new AbortController()
    fetch('/land.json',{signal:controller.signal}).then(r=>r.json()).then((data:number[])=>{
      for(let i=0;i<data.length;i+=2)points.push(xyz(data[i]/100,data[i+1]/100))
      dirty=true
    }).catch(()=>{})
    const resize=new ResizeObserver(()=>{
      width=c.clientWidth;height=c.clientHeight
      const scale=Math.min(devicePixelRatio,2)
      c.width=width*scale;c.height=height*scale
      ctx.setTransform(scale,0,0,scale,0,0)
      dirty=true
    })
    resize.observe(c)
    let hitPoints:{x:number;y:number;id:number}[]=[]
    function render(now:number) {
      if(!visible)return
      raf=requestAnimationFrame(render)
      const dt=Math.min(64,now-prev)
      if(!width||dt<30)return
      prev=now
      if(frozen.current&&!dragging&&!dirty&&target.current===null)return
      dirty=false
      if(!frozen.current)elapsed+=dt
      if(target.current!==null){
        const diff=target.current-rotation
        const d=diff-360*Math.round(diff/360)
        rotation+=reduced.matches?d:d*Math.min(1,dt/250)
        tilt+=(23-tilt)*.16
        if(Math.abs(d)<.22||reduced.matches)target.current=null
      }else if(!dragging&&!frozen.current)rotation+=dt*.0027
      const s=Math.sin(rotation*rad), co=Math.cos(rotation*rad), st=Math.sin(tilt*rad),ct=Math.cos(tilt*rad)
      const r=.38*Math.min(width,height),x0=width/2,y0=height/2
      function project(p:Point):Point {
        const a=p[2]*co+p[0]*s
        return [x0+r*(p[0]*co-p[2]*s),y0-r*(p[1]*ct-a*st),a*ct+p[1]*st]
      }
      function dot(x:number,y:number,size:number,fill:string) {
        ctx.fillStyle=fill;ctx.beginPath();ctx.arc(x,y,size,0,Math.PI*2);ctx.fill()
      }
      function arc(line:Point[],color:string,size:number){
        ctx.beginPath()
        let pen=false
        for(const p of line){
          const [x,y,z]=project(p)
          if(z<0&&(x-x0)**2+(y-y0)**2<=r*r){pen=false;continue}
          if(!pen)ctx.moveTo(x,y)
          else ctx.lineTo(x,y)
          pen=true
        }
        ctx.strokeStyle=color;ctx.lineWidth=size;ctx.stroke()
      }
      ctx.clearRect(0,0,width,height)
      const ocean=ctx.createRadialGradient(x0-r*.35,y0-r*.4,r*.1,x0,y0,r)
      ocean.addColorStop(0,'#184567');ocean.addColorStop(.72,'#0a2d4c');ocean.addColorStop(.98,'#041931');ocean.addColorStop(1,'#123f68')
      ctx.shadowBlur=38;ctx.shadowColor='#1573bb52'
      ctx.beginPath();ctx.arc(x0,y0,r,0,2*Math.PI);ctx.fillStyle=ocean;ctx.fill()
      ctx.shadowBlur=0;ctx.strokeStyle='#5293bb';ctx.lineWidth=.9;ctx.stroke()
      graticules.forEach(line=>arc(line,'#80c3e72b',.7))
      const size=Math.max(.84,r/189)
      ctx.beginPath()
      for(const p of points){
        const [x,y,z]=project(p)
        if(z<=0)continue
        const a=size*(.34+.7*z)
        ctx.moveTo(x+a,y);ctx.arc(x,y,a,0,Math.PI*2)
      }
      ctx.fillStyle='#75b7d7a8';ctx.fill()
      hitPoints=[]
      const order=curves.map((_,i)=>i).sort((a,b)=>Number(a===selected.current)-Number(b===selected.current))
      order.forEach(i=>{
        const line=curves[i]
        const active=i===selected.current
        const color=active?'#d1fb61':'#ade4ff'
        arc(line,active?color:'#93d5fb9c',active?1.85:.95)
        const [x,y,z]=project(line[Math.floor((elapsed/58+i*7)%80)])
        if(z>=0||(x-x0)**2+(y-y0)**2>r*r)dot(x,y,active?3.2:2.1,color)
        const [a,b,depth]=project(markers[i])
        if(depth>0) {
          hitPoints.push({x:a,y:b,id:i})
          dot(a,b,active?10:6,active?'#d1fb6144':'#93d5fb55');dot(a,b,active?5:3,color)
          if(active){
            ctx.font='500 13px "Geist Variable", sans-serif'
            const label=suppliers[i].city
            const w=ctx.measureText(label).width+24
            const left=Math.min(width-w-2,Math.max(2,a-w/2))
            ctx.fillStyle='#001529ed';ctx.beginPath();ctx.roundRect(left,b-45,w,29,6);ctx.fill()
            ctx.fillStyle='#fff';ctx.fillText(label,left+12,b-25)
          }
        }
      })
      const [hx,hy,hz]=project(hub)
      if(hz>0)dot(hx,hy,4,'white')
    }
    const observer=new IntersectionObserver(([entry])=>{
      visible=entry.isIntersecting
      cancelAnimationFrame(raf)
      if(visible)raf=requestAnimationFrame(render)
    })
    observer.observe(c)
    c.onpointerdown=e=>{px=e.clientX;py=e.clientY;dragging=true;target.current=null;c.setPointerCapture(e.pointerId)}
    c.onpointermove=e=>{if(dragging){rotation-=(e.clientX-px)*.37;tilt=Math.max(-65,Math.min(65,tilt+(e.clientY-py)*.34));px=e.clientX;py=e.clientY;dirty=true}}
    c.onpointerup=e=>{dragging=false;const pt=hitPoints.find(p=>Math.hypot(p.x-e.offsetX,p.y-e.offsetY)<13);if(pt)focus(pt.id)}
    c.onpointercancel=()=>{dragging=false}
    return ()=>{controller.abort();resize.disconnect();observer.disconnect();cancelAnimationFrame(raf);c.onpointerdown=c.onpointermove=c.onpointerup=c.onpointercancel=null}
  },[])
  return <section className="network band" id="network">
    <div className="network-body reveal">
      <div className="eyebrow"><Globe2 size={18}/> Supplier network</div>
      <h2>Where your orders<br/>come from.</h2>
      <p>Explore sample routes to the Bengaluru assembly site. Pick a supplier to see the order and its original deadline.</p>
      <div className="choose-location"><MapPin size={19}/><select value={index} aria-label="Locate supplier" onChange={e=>focus(Number(e.target.value))}>
        {suppliers.map((s,i)=><option value={i} key={s.name}>{s.name} · {s.city}</option>)}
      </select><ChevronDown size={17}/></div>
      <div className="map-order" aria-live="polite">
        <span>{order.id} <span>·</span> {order.quantity} {order.item.toLowerCase()}</span><span>Due {formatDate(order.due)}</span>
      </div>
    </div>
    <div className="map-area">
      <canvas ref={canvas} aria-label="Simulated three-dimensional supplier routes to Bengaluru. Drag to rotate or use the supplier selector."/>
      <div className="map-tools">
        <button className="round" aria-label="Recenter on selected supplier" onClick={()=>focus(index)}><RotateCcw size={16}/></button>
        <button className="round" aria-label={paused?'Play routes':'Pause routes'} onClick={()=>{frozen.current=!paused;pause(!paused)}}>{paused?<Play size={16}/>:<Pause size={16}/>}</button>
      </div>
    </div>
  </section>
}
