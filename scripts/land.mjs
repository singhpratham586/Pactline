// Derive a lightweight equal-area point cloud for the rotating globe.
import { feature } from 'topojson-client'
import { geoContains } from 'd3-geo'
import { readFileSync,writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
const require=createRequire(import.meta.url)
const atlas=JSON.parse(readFileSync(require.resolve('world-atlas/land-110m.json'),'utf8'))
const land=feature(atlas,atlas.objects.land)
const points=[]
const count = 25000
for(let i=0;i<count;i++) {
  const lat=Math.asin(1 - (2*i+1)/count)*180/Math.PI
  const lon=(i*137.507764)%360-180
  if(geoContains(land,[lon,lat]))points.push(Math.round(lon*100),Math.round(lat*100))
}
writeFileSync('apps/web/public/land.json',JSON.stringify(points))
