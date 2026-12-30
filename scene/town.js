import {T,make,box,ball,bar,cyl,ring,disc,sign,contact,bake,PI,TAU} from './kit.js'
const ivory=0xfff0cd,white=0xfffcf2,teal=0x267f7b,wood=0xae6844,ink=0x244458,sky=0x8ed1dd,
  corn=0xffc453,red=0xd95b48,green=0x5b9e5a,leaf=0x92c952,glass=0x6199a8,iron=0x35525b
const streets=['街道','广场','公园','车站']
function tree(p,x,z,s=1){
  const g=make(p,x,0,z)
  g.scale.setScalar(s)
  cyl(g,wood,0,1,0,.154,2.1,.103,8)
  for(const side of [-1,1])bar(g,wood,[0,1.14,0],[side*.48,1.94,.078],.104)
  box(g,green,0,2.38,0,1.69,1.62,1.53,.54)
  box(g,leaf,-.18,2.98,.026,1.311,.988,1.219,.36)
  box(g,0x7bba53,.476,2.216,.48,.984,1.03,.901,.36)
  box(g,0x9cc459,-.55,2.31,.53,.74,.741,.774,.3)
}
function bench(g,x,z){
  const obj=make(g,x,0,z)
  for(const side of [-1,1]){
    box(obj,iron,side*.761,.27,0,.112,.54,.54,.031)
    box(obj,iron,side*.764,.79,-.228,.088,.67,.093)
  }
  for(let i=0;i<3;i++)box(obj,wood,0,.538,-.238+i*.218,2.079,.097,.184,.014)
  for(let i=0;i<2;i++)box(obj,wood,0,.855+i*.185,-.21,2.079,.156,.088,.02)
}
function lamp(p,x,z){
  const g=make(p,x,0,z)
  cyl(g,ink,0,.238,0,.21,.48,.138)
  cyl(g,iron,0,1.888,0,.065,3.166)
  cyl(g,ink,0,3.34,0,.18,.157,.307,6)
  cyl(g,0xffe298,0,3.682,0,.238,.586,.306,6)
  cyl(g,ink,0,4.113,0,.405,.306,.049,6)
  ball(g,corn,0,4.274,0,.052)
}
function facade(p,x,y,z,w,tone,index){
  const g=make(p,x,0,z)
  box(g,tone,0,y/2,0,w,y,2.67,.064)
  box(g,ivory,0,y,0,w+.216,.228,2.932,.049)
  box(g,tone,0,y+.193,0,w-.23,.185,2.297)
  box(g,ivory,0,3.51,1.348,w+.05,.184,.235)
  for(let j=0;j<2;j++)for(let i=0;i<3;i++){
    const pos=(i-1)*w*.301, top=4.61+j*2.089
    if(top+.72>y)continue
    box(g,ivory,pos,top,1.34,1.078,1.438,.105)
    box(g,glass,pos,top,1.415,.883,1.238,.094)
    box(g,white,pos,top,1.475,.081,1.295,.058)
    box(g,white,pos,top+.332,1.474,.91,.061,.059)
    box(g,ivory,pos,top-.73,1.431,1.24,.11,.35)
    if(index%2===0)box(g,green,pos,top-.557,1.593,.94,.234,.155,.047)
  }
  const brand=[teal,red,ink,0x8372a0,corn][index%5]
  box(g,ink,0,1.205,1.343,w-.511,2.409,.09)
  for(let i=-1;i<=1;i++){
    box(g,i===0?glass:sky,i*w*.288,1.22,1.405,w*.263,2.168,.029)
    box(g,ivory,i*w*.288,1.708,1.475,w*.263,.061,.088)
  }
  box(g,brand,0,3.117,1.368,w-.41,.554,.212,.048)
  sign(g,['邮 局','面 包 房','时 计 店','花 店','小 镇 银 行'][index%5],0,3.127,1.486,2.33,.476)
  for(let i=0;i<12;i++){
    const stripe=i%2===0?brand:ivory
    box(g,stripe,(i-5.5)*(w-.18)/12,2.624,1.764,(w-.18)/12,.177,.988).rotation.x=.22
    box(g,stripe,(i-5.5)*(w-.18)/12,2.397,2.221,(w-.18)/12,.251,.09,.026)
  }
}
function neighborhood(g,place){
  const plaza=place==='广场',park=place==='公园',station=place==='车站'
  box(g,park?0x8fbb6a:0xdac5a4,0,-.182,0,60,.353,60)
  for(let i=-5;i<=5;i++){
    box(g,park?0xe4cc9c:0xdccdb6,i*2,-.034,.21,1.987,.062,park?3.47:5.45)
    if(!park)box(g,ivory,i*2,-.018,-2.48,1.984,.095,.244)
  }
  if(!park&&!plaza){
    box(g,0x707981,0,-.009,-4.89,60,.018,4.573)
    for(let i=-6;i<=6;i++)box(g,ivory,i*3,.006,-4.883,1.67,.013,.099)
    for(let i=0;i<7;i++)box(g,white,3.49,.006,-2.923-i*.602,1.966,.013,.299)
  }else{
    for(let i=-10;i<=10;i++){
      const x=i*1.79
      box(g,i%3===0?leaf:green,x,.441,-7.6,2,.98,1.31,.417)
      if(park&&i%2===0)tree(g,x,-7.615,1.5)
    }
  }
  for(let i=-4;i<=4;i++){
    const k=i+4
    facade(g,i*5.2,5.9+Math.sin(i*4.39)*1.45,-11-Math.abs(i%2),5.17,
      [0xdf9373,0x9ac7c2,0xe3b563,0xf3bb96,0x88b3bd][k%5],k)
    box(g,0x87b2b9,i*6,3,-17,5.593,9.703+3.12*Math.cos(i*8.14),3)
  }
  for(const s of [-1,1]){
    tree(g,4.3*s,-1.789,1.34)
    lamp(g,2.948*s,-1.918)
    for(let i=0;i<6;i++){
      const x=(3.21+i*.41)*s
      box(g,i%2?green:leaf,x,.287,-1.196,.54,.56+(i%3)*.138,.457,.161)
      ball(g,i%2?red:corn,x,.758,-1.104,.079)
    }
    tree(g,s*2.89,-6.88,1.05)
  }
  if(station){
    const wait=make(g,.073,0,-1.877)
    for(let s of [-1,1])box(wait,teal,1.957*s,1.543,-.289,.126,3.089,.173)
    box(wait,teal,0,3.207,0,4.46,.175,1.596,.055)
    box(wait,ink,0,3.059,.766,4.47,.463,.094)
    sign(wait,'17   扎 啤 小 镇 站',0,3.065,.825,3.43,.406)
    box(wait,ivory,1.181,1.813,-.243,1.13,1.428,.109,.035)
    sign(wait,'BUS',1.164,2.254,-.167,.863,.333,'#286a68')
    for(let i=0;i<5;i++)box(wait,teal,1.15,1.96-i*.148,-.166,.76,.047,.021)
    bench(wait,-.615,0)
    const bus=make(g,-1.917,0,-4.644)
    box(bus,0xf2a137,0,1.424,0,6.35,2.25,1.684,.216)
    box(bus,ivory,0,2.548,0,6.32,.247,1.61,.111)
    for(let i=0;i<6;i++)box(bus,glass,-2.547+i*1.012,1.79,.843,.911,.954,.063,.019)
    for(let x of [-2.107,2.107]){disc(bus,ink,x,.47,.865,.462,.178);disc(bus,ivory,x,.47,.977,.204)}
  }else if(plaza){
    const tower=make(g,-1.824,0,-5.421)
    box(tower,0xd28658,0,2.596,0,1.709,5.19,1.642,.085)
    for(let y of [.42,3.022,5.16])box(tower,ivory,0,y,0,1.936,.22,1.89)
    cyl(tower,teal,0,6.216,0,1.583,2.107,.085,4).rotation.y=PI/4
    disc(tower,ivory,0,4.104,.871,.669,.175)
    for(let j=0;j<12;j++)box(tower,ink,.512*Math.cos(j*PI/6),4.104+.512*Math.sin(j*PI/6),.968,.044,.095,.038).rotation.z=j*PI/6-PI/2
    bar(tower,ink,[0,4.1,.995],[-.302,4.363,.995],.074)
    bar(tower,ink,[0,4.1,1],[.263,4.24,1],.052)
    bench(g,1.805,-2.76)
  }else if(park){
    bench(g,-1.47,-2.267)
    for(let i=0;i<20;i++){
      const x=(i-9.5)*.577
      cyl(g,green,x,.185,-3.33,.026,.397)
      for(let j=0;j<4;j++)ball(g,i%3===1?0xffc64c:0xed7255,x+.073*Math.cos(j*PI/2),.406+.073*Math.sin(j*PI/2),-3.33,.064)
      ball(g,white,x,.409,-3.24,.046)
    }
  }else{
    const mail=make(g,1.925,0,-1.781)
    cyl(mail,teal,0,.803,0,.347,1.61)
    cyl(mail,ink,0,.082,0,.387,.163)
    ball(mail,teal,0,1.602,0,.349,.166,.351)
    box(mail,ink,0,1.363,.34,.423,.119,.034)
    sign(mail,'邮',0,.931,.357,.379,.373)
  }
}
function shelves(g,x,z,shop=false){
  box(g,shop?ivory:wood,x,1.413,z,2.26,2.867,.641,.052)
  for(let j=0;j<4;j++){
    const y=.203+j*.622
    box(g,shop?white:0x784530,x,y+.25,z+.334,2.043,.535,.142)
    for(let i=0;i<10;i++){
      const c=[sky,red,corn,ivory,teal][(j*3+i)%5]
      const a=x+(i-4.5)*.19
      if(shop){
        cyl(g,c,a,y+.228,z+.449,.084,.348)
        cyl(g,white,a,y+.423,z+.449,.051,.057)
      }else box(g,c,a,y+.236,z+.446,.171,.347+Math.sin(i*29+j)*.114,.226,.009)
    }
    box(g,shop?red:ivory,x,y-.039,z+.439,2.18,.123,.401)
  }
}
function room(g,place){
  const school=place==='教室',shop=place==='商店',home=place==='家里',clinic=place==='诊所'
  const wall=home?0xf6d8a7:clinic?0xcde6e1:shop?0xffd996:school?0xf2e8cb:0xc3d7df
  const back=home?0xc87648:school?teal:clinic?0x64b7b1:shop?red:0x406681
  box(g,wall,0,2.867,-3.92,15,5.8,.218)
  box(g,back,0,.613,-3.782,15,1.226,.121)
  box(g,ivory,0,1.21,-3.681,15,.08,.17)
  box(g,0xe9d8b9,0,-.202,0,22,.39,22)
  for(let i=-11;i<=11;i++)
    box(g,home||school?(i%2===0?0xe3b47a:0xd8ac77):(i%2===0?0xc8d2cb:0xd7dfda),
      i*.672,-.043,.27,.665,.085,10)
  for(const side of [-1,1]){
    box(g,wall,side*6,2.819,-.96,.199,5.9,6.29)
    const x=side*3.205
    box(g,ivory,x,2.767,-3.74,2.159,2.657,.146)
    box(g,0x8ad9e9,x,2.767,-3.63,1.969,2.464,.106)
    box(g,white,x,2.767,-3.546,.083,2.505,.083)
    box(g,white,x,2.767,-3.546,1.994,.067,.083)
    box(g,ivory,x,1.446,-3.541,2.293,.147,.46)
    if(!shop){
      cyl(g,0xcd714a,x,.347,-2.047,.251,.664,.387)
      for(let j=-2;j<=2;j++)ball(g,j%2?leaf:green,x+j*.172,1.088,-2.105,.148,.583,.148).rotation.z=-j*.351
    }
  }
  if(school){
    box(g,wood,0,2.569,-3.585,4.24,2.47,.171,.049)
    box(g,0x256455,0,2.57,-3.491,4.017,2.219,.044)
    sign(g,'小 镇 课 堂',0,3.192,-3.446,2.272,.553)
    sign(g,'1  +  1  =  ?',-.11,2.327,-3.437,2.167,.573)
    box(g,ivory,0,1.38,-3.427,4.286,.109,.265)
    for(const x of [-2.06,2.06]){
      box(g,wood,x,.864,-1.43,1.361,.179,.915,.054)
      for(const k of [-.48,.48])box(g,iron,x+k,.421,-1.43,.082,.851,.603)
      box(g,sky,x-.207,.996,-1.431,.739,.094,.522,.015)
    }
  }else if(home){
    box(g,0x369485,0,.375,-2.67,3.636,.626,1.41,.213)
    box(g,0x368575,0,.954,-3.12,3.65,1.352,.498,.156)
    for(let i=-1;i<=1;i++)box(g,0x6db3a4,i*1.032,.732,-2.492,1.008,.279,1.114,.117)
    for(let s of [-1,1]){
      box(g,teal,s*1.731,.725,-2.618,.435,.984,1.531,.151)
      box(g,s===1?red:corn,s*1.106,1.168,-2.691,.761,.679,.31,.103).rotation.z=-s*.201
    }
    box(g,wood,-.875,2.866,-3.571,1.47,1.527,.159,.045)
    box(g,sky,-.875,2.866,-3.463,1.318,1.364,.083)
    disc(g,corn,-.615,3.105,-3.399,.281)
    box(g,teal,-.883,2.529,-3.383,1.319,.609,.067)
    // A wall shelf with books, clear of the foreground prop silhouette.
    box(g,wood,1.552,2.723,-3.507,1.62,.096,.32,.029)
    for(let i=0;i<5;i++){
      const high=[.43,.62,.51,.48,.59][i],x=1.118+i*.155
      box(g,[ink,teal,corn,ivory,red][i],x,2.773+high/2,-3.507,.148,high,.239,.009)
      box(g,ivory,x,2.847,-3.376,.138,.025,.011)
    }
  }else if(shop){
    for(const x of [-2.365,0,2.365])shelves(g,x,-3.146,true)
    box(g,red,0,3.318,-3.057,6.919,.705,.367)
    sign(g,'便 利 商 店',0,3.327,-2.837,2.673,.675)
  }else if(clinic){
    box(g,ivory,0,2.943,-3.58,1.661,1.69,.245,.164)
    box(g,red,0,2.943,-3.414,1.156,.319,.109)
    box(g,red,0,2.943,-3.409,.319,1.152,.109)
    bench(g,-1.677,-2.482)
    box(g,white,1.6,.769,-2.588,1.551,1.496,.874,.073)
    for(let i=0;i<3;i++)box(g,teal,1.6,.306+i*.428,-2.131,.477,.107,.095)
  }else{
    shelves(g,-1.935,-3.268)
    box(g,wood,1.14,.506,-2.4,2.615,1.036,1.217,.073)
    box(g,ink,1.14,1.371,-2.535,.241,.66,.139)
    box(g,ink,1.14,1.851,-2.526,1.642,1.024,.137,.043)
    box(g,sky,1.14,1.851,-2.45,1.5,.874,.022)
    for(let j=0;j<4;j++)box(g,j===1?corn:teal,.711+j*.302,1.66+j*.067,-2.415,.165,.334+.121*j,.032)
  }
}
export function town(scene,place){
  const world=make(scene)
  if(streets.includes(place))neighborhood(world,place)
  else room(world,place)
  bake(world)
  return world
}
