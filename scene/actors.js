import {T,make,box,cyl,disc,ball,bar,ring,bake,v,between,contact,clamp,smooth,lerp,TAU,PI} from './kit.js'
import {prop} from './props.js'

const profiles={
  小麦:[0xf3ab38,0x1c5263,0x613621,0xf2ac70,0xf6f1dc,'cap'],
  阿树:[0x197c76,0x243452,0x37272a,0xcd8356,0xffcb69,'curl'],
  小米:[0xdb604f,0x393d66,0x372536,0xffbd88,0xffdd84,'buns'],
  方叔:[0x476391,0x2b3245,0x4d3937,0xe39a65,0xd9f1ec,'glasses'],
  小圆:[0x9265ad,0x532f48,0x773f31,0xffc391,0xffdf9b,'bob'],
  阿南:[0x3677c0,0x293652,0x241d26,0xa96847,0xec7045,'band']
}
const ink=0x271d29,white=0xfff5e4,shoe=0x292d39

function face(head,skin,hair,accent,style){
  const fixed=make(head)
  box(fixed,skin,0,.425,0,.95,.906,.856,.18)
  for(const s of [-1,1]){
    box(fixed,skin,.467*s,.373,.007,.132,.212,.164,.054)
    box(fixed,0xd77a59,.473*s,.374,.097,.066,.105,.019,.009)
    ball(fixed,0xe88962,s*.29,.29,.415,.084,.038,.012)
    box(fixed,hair,s*.437,.592,-.12,.14,.292,.586,.067)
    if(style==='glasses')ring(fixed,ink,s*.188,.438,.467,.145,.017)
  }
  if(style==='glasses')box(fixed,ink,0,.448,.471,.084,.022,.033)
  box(fixed,hair,0,.839,-.063,1.031,.29,.921,.118)
  box(fixed,hair,0,.549,-.363,.96,.644,.198,.086)
  for(let i=-2;i<=2;i++){
    const x=i*.182
    box(fixed,hair,x,.754-Math.cos(i*1.5)*.036,.368,.25,.19+.045*(i%2),.187,.071).rotation.z=.16-i*.03
  }
  if(style==='cap'){
    box(fixed,0xcc4936,0,.935,-.051,1.072,.293,1,.138)
    box(fixed,0xe95036,.04,.817,.46,1.012,.094,.465,.045).rotation.x=.09
    disc(fixed,white,0,.97,.451,.081,.02)
    box(fixed,0xe95036,0,.97,.47,.041,.095,.015,.006)
    ball(fixed,0x962f2a,0,1.087,-.057,.061,.021,.061)
  }
  if(style==='curl'||style==='band'){
    for(let j=0;j<11;j++){
      const a=j*TAU/11
      ball(fixed,hair,.385*Math.cos(a),.87+.032*Math.sin(5*a),.33*Math.sin(a),.164,.16,.175)
    }
    if(style==='band'){
      box(fixed,accent,0,.738,0,1.045,.126,.994,.06)
      box(fixed,white,0,.74,.5,.22,.041,.014)
    }
  }
  if(style==='buns'||style==='bob'){
    for(const s of [-1,1]){
      box(fixed,hair,.449*s,.437,-.026,.143,.664,.712,.066)
      if(style==='buns'){
        ball(fixed,accent,s*.482,.855,-.158,.173,.17,.164)
        ball(fixed,hair,s*.586,.938,-.207,.234,.229,.241)
      }
    }
    if(style==='bob')box(fixed,accent,.336,.696,.459,.189,.052,.045,.019).rotation.z=-.31
  }
  box(fixed,skin,0,.337,.432,.097,.083,.082,.032)
  bake(fixed)
  const eyes=[-1,1].map(s=>{
    const eye=make(head,s*.196,.424,.435)
    ball(eye,ink,0,0,0,.052,.079,.022)
    ball(eye,white,-.013,.035,.021,.015,.018,.009)
    const brow=box(head,hair,s*.199,.576,.435,.168,.032,.022,.011)
    return {eye,brow,s}
  })
  const mouth=make(head,0,.223,.441)
  const inner=ball(mouth,0x562732,0,0,0,.105,.039,.022)
  const tongue=ball(mouth,0xff8176,0,-.022,.018,.058,.017,.008)
  const teeth=box(mouth,white,0,.023,.019,.135,.02,.012,.007)
  return (t,mood,energy,seed)=>{
    const blink=clamp(1-Math.abs((t+seed)%3.12-1.5)*16)
    const surprised=mood==='震惊',happy=mood==='高兴',sad=mood==='伤心',angry=mood==='生气'
    for(const {eye,brow,s} of eyes){
      eye.scale.y=(1-.96*blink)*(surprised?1.44:happy?.71:1)
      eye.position.x=.196*s+Math.sin(t*3.1+seed)*.013
      brow.rotation.z=s*(angry?.47:sad||mood==='紧张'?-.35:happy?-.15:.06)
      brow.position.y=(surprised?.603:angry?.535:.568)+(mood==='好奇'&&s===1?.041:0)
    }
    mouth.scale.y=surprised?1.98:.54+energy*1.48+(happy?.56:0)
    mouth.scale.x=surprised?.62:happy?1.35:1
    tongue.visible=energy>.27||happy||surprised
    teeth.visible=happy||angry
    inner.position.y=sad?-.009:0
  }
}

// Two segment inverse kinematics, with a separate bend plane for elbows and knees.
function chain(a,b,pole,len){
  const axis=b.clone().sub(a)
  const d=clamp(axis.length(),.001,len*2-.001)
  axis.normalize()
  const perp=pole.clone().addScaledVector(axis,-pole.dot(axis)).normalize()
  return a.clone().addScaledVector(axis,d/2).addScaledVector(perp,Math.sqrt(Math.max(0,len*len-d*d/4)))
}
function limb(group,s,shirt,skin,pants,accent){
  const armA=box(group,shirt,0,0,0,.275,1,.302,.047)
  const armB=box(group,skin,0,0,0,.205,1,.224,.045)
  const cuff=ball(group,shirt,0,0,0,.128,.098,.137)
  const hand=make(group)
  box(hand,skin,0,0,0,.237,.235,.265,.063)
  box(hand,skin,-s*.091,.043,.104,.101,.134,.109,.033)
  if(s<0){
    box(hand,shoe,0,.117,0,.246,.066,.241,.032)
    box(hand,accent,0,.126,.126,.11,.112,.029,.024)
  }
  bake(hand)
  const legA=box(group,pants,0,0,0,.303,1,.338,.039)
  const legB=box(group,pants,0,0,0,.277,1,.294,.034)
  const knee=ball(group,pants,0,0,0,.137,.114,.146)
  const foot=make(group)
  box(foot,shoe,0,.132,.072,.325,.208,.497,.064)
  box(foot,white,0,.056,.072,.349,.098,.52,.035)
  box(foot,accent,0,.204,.179,.211,.04,.067,.019)
  box(foot,white,0,.16,.307,.204,.038,.022,.009)
  bake(foot)
  return {hand,pose(hip,shoulder,wrist,sole,rotation){
    const ankle=sole.clone().add(v(0,.213,0))
    const k=chain(hip,ankle,v(0,0,1),.377)
    between(legA,hip,k);between(legB,k,ankle)
    knee.position.copy(k)
    foot.position.copy(sole);foot.rotation.x=rotation;foot.rotation.y=s*.092
    const elbow=chain(shoulder,wrist,v(s*.46,-.66,-.82),.395)
    between(armA,shoulder,elbow);between(armB,elbow,wrist)
    cuff.position.copy(elbow);hand.position.copy(wrist)
    hand.rotation.z=s*.06
  }}
}
export function character(parent,name,item='无',guest=false){
  const [shirt,pants,hair,skin,accent,style]=profiles[name]||profiles.小麦
  const actor=make(parent),body=make(actor),trunk=make(body)
  const fixed=make(trunk)
  box(fixed,pants,0,.016,0,.651,.225,.414,.072)
  box(fixed,shirt,0,.408,0,.728,.798,.47,.11)
  box(fixed,accent,0,.09,.003,.739,.105,.483,.042)
  box(fixed,skin,0,.82,0,.281,.202,.26,.041)
  box(fixed,accent,0,.772,.007,.433,.098,.449,.046)
  if(style==='cap'||style==='glasses'){
    for(const s of [-1,1])box(fixed,pants,s*.231,.605,.232,.082,.415,.044,.017)
    box(fixed,pants,0,.248,.227,.671,.409,.083,.029)
    for(const s of [-1,1])disc(fixed,0xf6be43,s*.231,.433,.276,.026,.01)
    box(fixed,shirt,0,.231,.273,.24,.112,.015,.007)
  }else{
    box(fixed,accent,0,.506,.233,.244,.138,.027,.01)
    box(fixed,white,0,.506,.249,.106,.044,.019,.005)
  }
  bake(fixed)
  const head=make(trunk,0,.813,.023)
  const expression=face(head,skin,hair,accent,style)
  const limbs=[-1,1].map(side=>limb(body,side,shirt,skin,pants,accent))
  const thing=prop(body,item),carry=item!=='无'
  const shade=contact(actor,0,0,1.84,1.12,.42)
  const offset=guest?1.27:.24
  const seed=Object.keys(profiles).indexOf(name)*.37+offset
  function pose(t,u,shot,energy){
    const action=guest?(['讲述','点头','挥手','惊退'][shot.start%4]):shot.action
    const walk=action==='走'||action==='跑',run=action==='跑',dance=action==='跳舞'
    const jump=action==='跳'||action==='庆祝',fall=action==='摔倒',bend=action==='蹲下'
    const stride=TAU*(run?2.18:1.46)*t
    const gait=Math.sin(stride)
    const beat=Math.sin(t*TAU*1.7+seed),ease=smooth(u/.22)
    const f=clamp((u-.16)/.59),height=jump?4*f*(1-f)*(action==='跳'?.732:.36):0
    const slump=fall?smooth((u-.21)/.40):0
    const recoil=action==='惊退'?Math.sin(PI*smooth(u/.77)):0
    const squat=(bend?.435*Math.sin(PI*smooth(u)):0)+(jump?.116*Math.exp(-Math.pow((u-.14)*17,2))+.074*Math.exp(-Math.pow((u-.77)*19,2)):0)
    const bob=walk?.061*Math.abs(gait):dance?.05*(1+beat):.012*Math.sin(t*4.8+seed)
    const hips=.905+bob-squat
    body.rotation.z=slump*1.51
    body.position.set(slump*.73,height+.29*slump,-.28*recoil)
    shade.material.opacity=.44-height*.32
    shade.scale.x=1.88+slump*1.52;shade.position.x=-.45*slump
    trunk.position.set(dance?.078*beat:0,hips,-squat*.26)
    trunk.rotation.set((run?.17:0)+(bend?.38*Math.sin(PI*u):0)-.26*recoil,dance?beat*.34:walk?gait*.105:.052*beat,
      dance?-.148*beat:walk?.046*gait:action==='思考'?-.07:.018*beat)
    head.rotation.y=action==='寻找'?.63*Math.sin(t*4):action==='摇头'?.41*Math.sin(t*12):.081*Math.sin(t*3.2+seed)
    head.rotation.x=(action==='阅读'?.29:carry?.082:0)+(action==='点头'?.23*Math.sin(t*10):.035*beat)-.23*recoil
    head.rotation.z=(action==='思考'?.164:0)+.043*Math.sin(t*4.4+seed)
    expression(t,guest?'好奇':shot.mood,guest?0:energy,seed)
    trunk.updateMatrix()
    for(let i=0;i<2;i++){
      const s=i?1:-1
      const hip=v(s*.179,0,0).applyMatrix4(trunk.matrix)
      const shoulder=v(s*.434,.681,0).applyMatrix4(trunk.matrix)
      const step=s*gait
      let footLift=walk?Math.max(0,s*Math.cos(stride))*(run?.247:.126):dance?.12*Math.max(0,s*beat):height*.2
      const sole=v(s*(.191+(dance?.087*Math.max(0,s*beat):0)),footLift,walk?(run?.35:.29)*step:.032*s)
      let x=s*.506,y=hips+.012,z=.11
      if(walk){z-=step*(run?.498:.32);y+=run?.279+.17*Math.abs(step):.126*Math.abs(step)}
      if(['庆祝','跳舞'].includes(action)||jump){x=s*.768;y=hips+.99+s*.18*beat;z=.154}
      else if(action==='挥手'&&s===-1){x=s*(.69+.139*Math.sin(t*14));y=hips+1.19;z=.25}
      else if(action==='指向'&&s===-1){x=-.96;y=hips+.799+.13*beat;z=.343}
      else if(action==='讲述'&&s===-1){x=-.574;y=hips+.302+.156*beat;z=.397}
      else if(action==='思考'&&s===-1){x=-.2;y=hips+.943;z=.452}
      else if(action==='惊退'){x=s*.518;y=hips+.157+.681*recoil;z=.37}
      else if(action==='摔倒'){x=s*(.474+.485*slump);y=hips+.33*slump;z=.405}
      if(carry&&s===1){
        x=item==='伞'?.703:.474;y=hips+.163+.141*ease+.031*beat;z=.486
        if(action==='展示'||shot.camera==='道具特写'){x=.346;y+=.057*ease;z+=.123*ease}
        if(action==='阅读'){x=.184;z=.57}
        thing.position.set(x,y+(item==='伞'?.116:.309),z+.109)
        thing.rotation.y=-.217+.192*Math.sin(t*3)
        thing.rotation.z=(item==='伞'?-.038:-.075)*beat
        if(/巨型|巨大|大得/.test(shot.text)){
          const grow=smooth(u/.41)
          thing.position.set(1.146,1.294,0)
          thing.scale.setScalar(1+2.068*grow)
          thing.rotation.z=-.056*beat
          x=.601;y=hips+.117;z=.267
        }else if(/落下|掉下|从天而降/.test(shot.text)){
          const k=clamp(u/.47)
          const bounce=(u-.47)/.32
          thing.position.y+=3.693*(1-k*k)+(bounce>0&&bounce<1?.38*4*bounce*(1-bounce):0)
          thing.rotation.z+=(1-k)*2.4
        }
      }
      limbs[i].pose(hip,shoulder,v(x,y,z),sole,footLift*.76)
    }
  }
  return {actor,body,pose,thing,head,shade}
}
