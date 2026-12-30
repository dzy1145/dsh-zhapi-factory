import {T,make,bake,release,clamp,smooth,lerp,v,TAU,PI} from './kit.js'
import {town} from './town.js'
import {character} from './actors.js'

const W=1080,H=1920
const canvas=document.createElement('canvas')
canvas.width=W;canvas.height=H
const ctx=canvas.getContext('2d',{alpha:false,willReadFrequently:false})
const gl=document.createElement('canvas')
const scene=new T.Scene(),camera=new T.PerspectiveCamera(37,W/H,.08,95)
let plan,renderer,hero,mate,block,place='',shotIndex=-1,capIndex=0,shots,previous=null
const point=v(),aim=v(),pos=v()
const sky=document.createElement('canvas')
sky.width=16;sky.height=512
const brush=sky.getContext('2d')
const skyColor=brush.createLinearGradient(0,0,0,512)
skyColor.addColorStop(0,'#65c1ec');skyColor.addColorStop(.5,'#bcf3fa');skyColor.addColorStop(1,'#fff2d1')
brush.fillStyle=skyColor;brush.fillRect(0,0,16,512)
const tex=new T.CanvasTexture(sky)
tex.colorSpace=T.SRGBColorSpace
scene.background=tex
scene.fog=new T.FogExp2(0xbfdfef,.037)
const sun=new T.DirectionalLight(0xffebcc,2.21)
sun.position.set(-4.64,8.94,4.01)
sun.target.position.set(0,1.51,-.42)
sun.castShadow=true
sun.shadow.bias=-.00032
sun.shadow.normalBias=.018
sun.shadow.radius=3
Object.assign(sun.shadow.camera,{top:5.1,bottom:-5.1,left:-5.1,right:5.1,near:.5,far:26})
sun.shadow.camera.updateProjectionMatrix()
const rim=new T.DirectionalLight(0xf9ffe4,1.64)
rim.position.set(3.32,4.55,-3.74)
const soft=new T.HemisphereLight(0xfffaff,0xffcfaa,1.84)
scene.add(soft,sun,sun.target,rim)
function init(data){
  plan=data;shots=data.parts
  const fine=data.quality==='精细'
  renderer=new T.WebGLRenderer({canvas:gl,antialias:fine,alpha:false,powerPreference:'high-performance'})
  renderer.setSize(W,H,false)
  renderer.shadowMap.enabled=true
  renderer.shadowMap.type=T.PCFShadowMap
  const size=fine?2048:1024
  sun.shadow.mapSize.set(size,size)
  renderer.outputColorSpace=T.SRGBColorSpace
  if(!renderer.capabilities.isWebGL2)throw Error('需要 WebGL 2')
  return {width:gl.width,height:gl.height}
}
function reset(i){
  const shot=shots[i]
  if(place!==shot.place){
    if(block)release(block)
    block=town(scene,shot.place)
    place=shot.place
  }
  if(hero)release(hero.actor)
  if(mate)release(mate.actor)
  hero=character(scene,shot.actor,shot.prop)
  mate=shot.partner==='无'?null:character(scene,shot.partner,'无',true)
  if(mate)mate.actor.scale.setScalar(.967)
  shotIndex=i
}
function frameCamera(shot,u,t){
  const side=(shotIndex%2===1?1:-1)
  const two=!!mate&&shot.camera==='双人'
  const large=/巨大|巨型|大得/.test(shot.text)&&shot.prop!=='无'
  const run=shot.action==='跑'||shot.action==='走'
  const runDir=side*(shot.action==='跑'?2.48:1.66)*(u-.5)
  const x=two?-.635:run?runDir:large?-.566:mate?-.151:0
  const travel=run&&shot.camera==='跟拍'
  const turn=shot.action==='转身'?smooth((u-.12)*1.58)*PI*1.94:0
  hero.actor.position.set(x,0,.1+(run?.48*u:0))
  hero.actor.rotation.y=turn+(two?.45:run?side*.94:mate?.259:.043*Math.sin(t*3.1))
  hero.actor.updateMatrixWorld(true)
  if(mate){
    mate.actor.position.set(two?.661:.941,0,two?-.206:-.791)
    mate.actor.rotation.y=two?-.552:-.76
  }
  let h=3.59,cy=1.565,angle=side*(.22-.163*u),elevation=.049
  let tx=hero.actor.position.x,tz=hero.actor.position.z+.196
  if(shot.camera==='全景') {h=4.769;cy=1.16;angle=side*(.19+.124*u);elevation=.115}
  if(shot.camera==='低角度'){h=4.116;cy=1.296;elevation=-.177;angle=side*(.243-.184*u)}
  if(shot.camera==='俯拍'){h=4.406;cy=1.423;elevation=.436;angle=side*(.268-.148*u)}
  if(shot.camera==='跟拍'){h=4.456;cy=1.209;elevation=.031;angle=side*(.368-.173*u);tx+=side*.083}
  if(shot.camera==='近景'){h=2.595;cy=1.965;angle=side*(.166-.157*u);tz+=.105}
  if(shot.camera==='道具特写'&&shot.prop!=='无'){
    hero.thing.getWorldPosition(point)
    h=2.833;tx=lerp(hero.actor.position.x,point.x,.61);tz=point.z-.188
    cy=lerp(1.759,point.y,.31);angle=side*(.172-.249*u)
    if(shot.prop==='伞'||shot.prop==='气球'){h=4.45;cy=1.714;tx+=.116}
  }
  if(two){h=5.262;cy=1.115;tx=0;tz=.133;angle=.143*(1-2*u)}
  if(large&&!two){h=5.54;cy=1.247;tx=.067;tz=.315;angle=-.081+.141*u}
  if(/落下|掉下|从天而降/.test(shot.text)){h=5.079;cy=1.627;tx=.107;tz=.26;angle=-.15+.129*u}
  if(['跳','庆祝','跳舞'].includes(shot.action)){h=Math.max(5.017,h);cy=1.487}
  if(shot.action==='摔倒'){
    const fall=smooth((u-.14)/.52)
    h=5.628;tx-=.569*fall;cy=lerp(1.229,.629,fall);angle=lerp(angle,.521,fall)
  }
  if(shot.action==='蹲下')cy-=.364*Math.sin(PI*smooth(u))
  if(run&&!travel&&h<3.31){h=3.791;cy=1.573}
  if(!two&&shot.prop!=='无'&&h<3.16&&shot.camera!=='道具特写')tx+=.108
  h*=1-.054*smooth(u)
  if(shot.mood==='震惊')h*=1-.045*Math.sin(PI*smooth(u/.35))
  aim.set(tx,cy+.01*Math.sin(t*2.33),tz)
  const dist=.5*h/Math.tan(camera.fov*PI/360)
  pos.set(Math.sin(angle)*Math.cos(elevation),Math.sin(elevation),Math.cos(angle)*Math.cos(elevation))
  camera.position.copy(pos.multiplyScalar(dist).add(aim))
  camera.lookAt(aim)
}
function caption(f){
  if(!plan.captions.length)return
  while(capIndex+1<plan.captions.length&&plan.captions[capIndex].end<=f)capIndex++
  const c=plan.captions[capIndex]
  if(f<c.start||f>=c.end)return
  const alpha=smooth((f-c.start+1)/3)
  const progress=clamp((f-c.start+.5)/(c.end-c.start))
  const chars=[...c.text]
  const size=Math.min(102,Math.floor(908/Math.max(1,chars.length)))
  ctx.save()
  ctx.translate(W/2,H*.781+(1-alpha)*13)
  const scale=.953+.047*alpha+.031*Math.sin(PI*clamp((f-c.start)/5))
  ctx.scale(scale,scale)
  ctx.textBaseline='middle'
  ctx.textAlign='center'
  ctx.font='bold '+size+'px "Microsoft YaHei","DengXian",sans-serif'
  ctx.letterSpacing='4px'
  ctx.lineJoin='round'
  const width=ctx.measureText(c.text).width
  if(width>927)ctx.scale(927/width,1)
  ctx.strokeStyle='rgba(24,24,28,.97)';ctx.lineWidth=14
  ctx.shadowColor='rgba(10,8,7,.45)';ctx.shadowBlur=14;ctx.shadowOffsetY=9
  ctx.strokeText(c.text,0,0)
  ctx.shadowColor='transparent'
  ctx.lineWidth=2.6
  ctx.fillStyle='#fffdf5';ctx.strokeStyle='#fffdf5'
  ctx.strokeText(c.text,0,0);ctx.fillText(c.text,0,0)
  ctx.beginPath()
  ctx.rect(-width*.5-4,-size,width*progress+4,size*2);ctx.clip()
  ctx.strokeStyle=ctx.fillStyle='#ffdb56'
  ctx.strokeText(c.text,0,0);ctx.fillText(c.text,0,0)
  ctx.restore()
}
function draw(f){
  if(f<0||f>=plan.frames)throw Error('帧号越界')
  let i=shotIndex<0?0:shotIndex
  while(i+1<shots.length&&f>=shots[i].end)i++
  if(i!==shotIndex)reset(i)
  const shot=shots[i]
  const u=(f-shot.start+.5)/(shot.end-shot.start)
  const t=f/24
  const energy=.69*plan.volume[f]+.31*(plan.volume[f-1]||0)
  hero.pose(t,u,shot,energy)
  if(mate)mate.pose(t,u,shot,0)
  frameCamera(shot,u,t)
  renderer.render(scene,camera)
  if(renderer.getContext().isContextLost())throw Error('图形设备中断')
  ctx.drawImage(gl,0,0)
  caption(f)
  return canvas.toDataURL('image/jpeg',plan.quality==='精细'?.973:.934).slice(23)
}
window.zhapi={init,draw}
