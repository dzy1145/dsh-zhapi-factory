import * as T from 'three'
import {RoundedBoxGeometry} from 'three/addons/geometries/RoundedBoxGeometry.js'
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js'
export {T}
export const PI=Math.PI,TAU=2*PI
export const clamp=(a,min=0,max=1)=>Math.min(max,Math.max(min,a))
export function smooth(x){x=clamp(x);return x*x*(3-2*x)}
export const lerp=(a,b,t)=>a+(b-a)*t
export const v=(x=0,y=0,z=0)=>new T.Vector3(x,y,z)
const geometries=new Map(),surfaces=new Map()
function cache(key,create){
  if(!geometries.has(key))geometries.set(key,create())
  return geometries.get(key)
}
export function mat(color){
  if(color?.isMaterial)return color
  if(!surfaces.has(color))surfaces.set(color,new T.MeshStandardMaterial({color,roughness:.82}))
  return surfaces.get(color)
}
export function make(parent,x=0,y=0,z=0){
  const g=new T.Group()
  g.position.set(x,y,z)
  if(parent)parent.add(g)
  return g
}
function mesh(parent,geometry,color,x,y,z){
  const m=new T.Mesh(geometry,mat(color))
  m.position.set(x,y,z)
  m.castShadow=m.receiveShadow=true
  parent.add(m)
  return m
}
export function box(parent,c,x,y,z,w,h,d,r=0){
  const geo=r?cache(['r',w,h,d,r].join(),()=>new RoundedBoxGeometry(w,h,d,1,Math.min(w/2,h/2,d/2,r))):
    cache('box',()=>new T.BoxGeometry())
  const m=mesh(parent,geo,c,x,y,z)
  if(!r)m.scale.set(w,h,d)
  return m
}
export function ball(parent,c,x,y,z,w,h=w,d=w){
  const m=mesh(parent,cache('ball',()=>new T.SphereGeometry(1,16,10)),c,x,y,z)
  m.scale.set(w,h,d)
  return m
}
export function cyl(parent,c,x,y,z,r,h,top=r,sides=20){
  const ratio=top/r
  const obj=mesh(parent,cache('c'+ratio+'-'+sides,()=>new T.CylinderGeometry(ratio,1,1,sides)),c,x,y,z)
  obj.scale.set(r,h,r)
  return obj
}
export function disc(parent,c,x,y,z,r,h=.05){
  const obj=cyl(parent,c,x,y,z,r,h,r,32);obj.rotation.x=PI/2;return obj
}
export function ring(parent,c,x,y,z,r,t){
  return mesh(parent,cache('tor'+r+','+t,()=>new T.TorusGeometry(r,t,8,32)),c,x,y,z)
}
export function between(obj,a,b){
  const delta=b.clone().sub(a)
  obj.position.copy(a).lerp(b,.5)
  obj.scale.y=Math.max(.0001,delta.length())
  obj.quaternion.setFromUnitVectors(v(0,1,0),delta.normalize())
}
export function bar(parent,c,a,b,w=.05,d=w){
  const obj=box(parent,c,0,0,0,w,1,d)
  between(obj,v(...a),v(...b))
  return obj
}
export function canvasMaterial(w,h,paint){
  const canvas=document.createElement('canvas')
  canvas.width=w;canvas.height=h
  paint(canvas.getContext('2d'),w,h)
  const tex=new T.CanvasTexture(canvas)
  tex.colorSpace=T.SRGBColorSpace
  tex.anisotropy=4
  return new T.MeshBasicMaterial({map:tex,transparent:true,depthWrite:false})
}
const signs=new Map()
export function sign(parent,text,x,y,z,w,h,color='#fff6df',bg){
  const key=[text,w,h,color,bg].join('|')
  if(!signs.has(key)){
    signs.set(key,canvasMaterial(Math.round(196*w/h),196,(ctx,p,q)=>{
      if(bg){ctx.fillStyle=bg;ctx.fillRect(0,0,p,q)}
      ctx.textAlign='center';ctx.textBaseline='middle'
      ctx.font='bold '+Math.min(q*.70,p/(text.length+.3))+'px "Microsoft YaHei",sans-serif'
      ctx.fillStyle=color
      ctx.fillText(text,p*.5,q*.53,p*.94)
    }))
  }
  const g=mesh(parent,cache('plane',()=>new T.PlaneGeometry()),signs.get(key),x,y,z)
  g.scale.set(w,h,1)
  g.castShadow=g.receiveShadow=false
  return g
}
let shadowMap
export function contact(parent,x,z,w,h,opacity=.33){
  shadowMap??=canvasMaterial(128,128,ctx=>{
    const grad=ctx.createRadialGradient(64,64,0,64,64,63)
    grad.addColorStop(0,'#36252a');grad.addColorStop(.4,'rgba(54,37,42,.74)');grad.addColorStop(1,'rgba(54,37,42,0)')
    ctx.fillStyle=grad;ctx.fillRect(0,0,128,128)
  })
  const m=mesh(parent,cache('plane',()=>new T.PlaneGeometry()),shadowMap.clone(),x,.009,z)
  m.material.opacity=opacity;m.rotation.x=-PI/2;m.scale.set(w,h,1)
  m.castShadow=m.receiveShadow=false
  return m
}
// Batch rigid, multi-coloured pieces without losing the silhouette or the animated joints.
const solid=new T.MeshStandardMaterial({vertexColors:true,roughness:.79})
export function bake(parent){
  parent.updateWorldMatrix(true,true)
  const inv=parent.matrixWorld.clone().invert(),segments=[],remove=[]
  parent.traverse(o=>{
    if(!o.isMesh||o.material.map||o.material.vertexColors)return
    const geo=o.geometry.index?o.geometry.toNonIndexed():o.geometry.clone()
    geo.applyMatrix4(new T.Matrix4().multiplyMatrices(inv,o.matrixWorld))
    const arr=new Float32Array(geo.attributes.position.count*3)
    for(let i=0;i<arr.length;i+=3)o.material.color.toArray(arr,i)
    geo.setAttribute('color',new T.BufferAttribute(arr,3))
    geo.deleteAttribute('uv')
    segments.push(geo);remove.push(o)
  })
  if(!segments.length)return parent
  const geo=mergeGeometries(segments,false)
  if(!geo)throw Error('场景几何体组装失败')
  for(const seg of segments)seg.dispose()
  for(const obj of remove)obj.removeFromParent()
  const m=mesh(parent,geo,solid,0,0,0)
  m.userData.owned=true
  return parent
}
export function release(group){
  group.traverse(o=>{
    if(o.userData.owned)o.geometry.dispose()
    if(o.isMesh&&o.material.map&&!Array.from(signs.values()).includes(o.material))o.material.dispose()
  })
  group.removeFromParent()
}
