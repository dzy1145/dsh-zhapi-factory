import {make,box,cyl,disc,ring,ball,bar,bake,sign,PI,TAU} from './kit.js'
const ink=0x253448,red=0xed4e38,gold=0xffb63e,white=0xfff4dc,green=0x20826a,sky=0x46acca
export function clock(p){
  disc(p,red,0,0,0,.283,.175)
  disc(p,white,0,0,.096,.237)
  ring(p,0xf58b42,0,0,.126,.242,.017)
  for(let i=0;i<12;i++){
    const a=i*PI/6
    box(p,ink,.197*Math.sin(a),.197*Math.cos(a),.127,.014,i%3===0?.048:.026,.008).rotation.z=-a
  }
  bar(p,ink,[0,0,.14],[.12,.11,.14],.022)
  bar(p,ink,[0,0,.144],[-.085,.052,.144],.03)
  disc(p,red,0,0,.155,.022,.022)
  for(const s of [-1,1]){
    bar(p,ink,[s*.13,-.21,0],[s*.18,-.32,0],.044)
    bar(p,ink,[s*.1,.18,0],[s*.19,.317,0],.024)
    const g=make(p,.17*s,.255,0);g.rotation.z=-s*.6
    ball(g,red,0,.038,0,.114,.087,.094)
    cyl(g,gold,0,.004,0,.122,.03)
  }
  box(p,gold,0,.309,0,.076,.049,.056,.009)
  return p
}
function star(p){
  for(let i=0;i<5;i++){
    const unit=make(p);unit.rotation.z=i*TAU/5
    cyl(unit,gold,0,.106,0,.14,.36,0,4).rotation.y=PI/4
  }
}
export function prop(parent,key){
  const p=make(parent)
  if(key==='无')return p
  if(key==='闹钟')clock(p)
  else if(key==='苹果'){
    for(let s of [-1,1])ball(p,red,s*.062,-.042,0,.136,.158,.16)
    bar(p,0x663f28,[0,.08,0],[.03,.195,0],.032)
    ball(p,0x77b638,-.049,.167,0,.096,.047,.034).rotation.z=-.35
    ball(p,white,-.104,.019,.135,.023,.045,.016)
  }else if(key==='手机'){
    box(p,ink,0,0,0,.29,.54,.061,.035)
    box(p,sky,0,0,.03,.252,.49,.01,.01)
    box(p,ink,0,.208,.04,.092,.017,.008,.007)
    for(let i=0;i<3;i++)box(p,i===1?green:white,(i===1?.033:-.026),.091-i*.081,.043,.15,.05,.011,.01)
  }else if(key==='相机'){
    box(p,ink,0,0,0,.49,.31,.23,.035);box(p,ink,-.052,.18,0,.15,.091,.118)
    disc(p,0x96bfd5,0,0,.14,.124,.12);disc(p,0x183854,0,0,.21,.094)
    disc(p,white,-.038,.037,.242,.028,.01);disc(p,red,.176,.09,.12,.026)
  }else if(key==='书'){
    for(let s of [-1,1]){
      const b=make(p);b.rotation.y=-s*.34
      box(b,green,s*.148,0,0,.31,.413,.07,.012)
      box(b,white,s*.146,0,-.046,.285,.384,.04)
      box(b,gold,s*.146,.047,.041,.189,.102,.009)
    }
  }else if(key==='信'||key==='票'){
    box(p,white,0,0,0,.53,.325,.064,.015)
    for(let s of [-1,1])bar(p,key==='信'?red:sky,[s*.25,.146,.035],[0,-.032,.035],.014)
    if(key==='票')sign(p,'A 17',0,-.085,.045,.35,.109,'#965113')
    else disc(p,red,0,-.03,.045,.045,.022)
  }else if(key==='包裹'||key==='礼盒'||key==='手提箱'){
    const c=key==='包裹'?0xd89a55:key==='礼盒'?red:0x2c8c84
    box(p,c,0,0,0,.57,.405,.348,.04)
    if(key==='手提箱'){
      box(p,ink,0,.244,0,.196,.062,.06,.025)
      for(const x of [-.18,.18])box(p,white,x,0,0,.038,.416,.36)
    }else{
      box(p,gold,0,0,0,.095,.42,.36)
      box(p,gold,0,0,0,.586,.077,.36)
      if(key==='礼盒')for(const s of [-1,1])ring(p,gold,s*.071,.246,0,.072,.022)
    }
  }else if(key==='咖啡'){
    cyl(p,white,0,0,0,.115,.343,.158);cyl(p,ink,0,.176,0,.17,.045);cyl(p,green,0,0,0,.143,.156,.154)
    disc(p,white,0,0,.147,.06,.013)
  }else if(key==='金币'){
    disc(p,gold,0,0,0,.25,.083)
    ring(p,0xffe388,0,0,.045,.215,.014)
    sign(p,'¥',0,0,.049,.35,.37,'#bd631f')
  }else if(key==='气球'){
    bar(p,ink,[0,-.24,0],[.08,.44,0],.012)
    ball(p,red,.08,.77,0,.306,.374,.303)
    cyl(p,red,.08,.397,0,.057,.093,.013)
    ball(p,white,.01,.91,.246,.038,.085,.03)
  }else if(key==='伞'){
    cyl(p,ink,0,.483,0,.023,1.52)
    cyl(p,red,0,1.062,0,.85,.29,.084,10)
    cyl(p,ink,0,1.23,0,.024,.13)
    for(let i=0;i<10;i++){
      const a=i*TAU/10;ball(p,white,Math.cos(a)*.846,.921,Math.sin(a)*.846,.025)
    }
  }else if(key==='奖杯'){
    cyl(p,ink,0,-.261,0,.144,.084);cyl(p,gold,0,-.13,0,.056,.26)
    cyl(p,gold,0,.111,0,.102,.28,.211)
    for(let s of [-1,1])ring(p,gold,s*.2,.128,0,.099,.023)
  }else if(key==='钥匙'){
    ring(p,gold,-.15,.088,0,.12,.043);bar(p,gold,[-.08,.035,0],[.208,-.183,0],.07)
    bar(p,gold,[.16,-.135,0],[.076,-.239,0],.052)
  }else if(key==='蛋糕'){
    cyl(p,white,0,-.06,0,.244,.225);cyl(p,0xff7897,0,.05,0,.257,.066)
    cyl(p,sky,0,.146,0,.016,.166);ball(p,gold,0,.28,0,.037,.069,.037)
    for(let i=0;i<5;i++)ball(p,red,.16*Math.cos(i*TAU/5),.1,.16*Math.sin(i*TAU/5),.043)
  }else if(key==='球'){
    ball(p,0xe68632,0,0,0,.225);ring(p,ink,0,0,0,.223,.009)
    for(let s of [-1,1])ring(p,ink,0,0,0,.222,.008).rotation.y=s*1.04
  }else if(key==='放大镜'){
    ring(p,ink,0,.093,0,.201,.035)
    bar(p,0x8d5d39,[-.145,-.046,0],[-.34,-.292,0],.089)
  }else if(key==='胡萝卜'){
    cyl(p,0xff8827,0,0,0,.014,.42,.139,10)
    for(let i=-1;i<=1;i++)ball(p,green,i*.064,.276,0,.055,.13,.034).rotation.z=-i*.47
  }else if(key==='花'){
    cyl(p,green,0,-.053,0,.019,.55);ball(p,green,.075,0,0,.12,.058,.039).rotation.z=.66
    for(let i=0;i<7;i++)ball(p,red,.132*Math.sin(i*TAU/7),.25+.132*Math.cos(i*TAU/7),0,.084)
    disc(p,gold,0,.25,.076,.079)
  }else if(key==='喇叭'){
    cyl(p,white,0,.068,0,.083,.43,.211).rotation.z=-PI/2
    cyl(p,red,.211,.068,0,.22,.05).rotation.z=PI/2
    box(p,red,-.12,-.071,0,.069,.247,.096,.02)
  }else if(key==='铅笔'){
    cyl(p,gold,0,0,0,.055,.52,.055,6);cyl(p,0xffdfb6,0,.315,0,.055,.13,.003,6)
    cyl(p,red,0,-.299,0,.055,.084);cyl(p,ink,0,.376,0,.016,.042,0)
  }else if(key==='水瓶'){
    cyl(p,sky,0,-.04,0,.121,.407);cyl(p,sky,0,.211,0,.121,.092,.062)
    cyl(p,red,0,.284,0,.068,.077);cyl(p,white,0,0,0,.124,.167)
  }else if(key==='灯泡'){
    cyl(p,ink,0,-.155,0,.077,.152);ball(p,0xffde4a,0,.055,0,.176,.207,.177)
    for(let i=-2;i<=2;i++){
      const a=i*PI/4;bar(p,gold,[Math.sin(a)*.24,.06+Math.cos(a)*.24,0],[Math.sin(a)*.34,.06+Math.cos(a)*.34,0],.018)
    }
  }else if(key==='冰淇淋'){
    cyl(p,0xd38f47,0,-.087,0,.018,.36,.146,11);ball(p,0xffa4a5,0,.13,0,.171)
    ball(p,white,0,.279,0,.112);ball(p,red,.031,.396,0,.041)
  }else if(key==='帽子'){
    cyl(p,ink,0,-.11,0,.31,.038);cyl(p,ink,0,.026,0,.205,.26,.19);cyl(p,red,0,-.061,0,.211,.05)
  }else if(key==='锤子'){
    cyl(p,0x9c5931,0,-.033,0,.051,.5);box(p,ink,0,.19,0,.417,.185,.171,.019)
  }else star(p)
  return bake(p)
}
