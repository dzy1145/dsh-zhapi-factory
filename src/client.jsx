import {useEffect,useState} from 'react'

export const name='zhapi-factory-panel'
export const inject=['slots','layout','uiWorkspace']
const id='zhapi-factory', base='/api/zhapi-factory'
function Icon({size=18}){
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor"
    strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M3 20V10l6-3v4l6-4v4l1.7-1 1-7h2l1.3 17H3Z"/><path d="m9 14 2 1.7-2 1.7m5-3.4-2 1.7 2 1.7M5 3v4M3 5h4"/>
  </svg>
}
async function query(path,value){
  const r=await fetch(base+path,{method:value?'POST':'GET',credentials:'same-origin',cache:'no-store',
    headers:{'X-Zhapi-Panel':'1','Content-Type':'application/json'},body:value?JSON.stringify(value):undefined})
  const body=await r.json().catch(()=>({error:'无法连接 DSH 本机服务'}))
  if(!r.ok||body.error)throw Error(body.error||'无法连接工厂')
  return body
}
const button={display:'inline-flex',alignItems:'center',justifyContent:'center',gap:8,borderRadius:11,border:'none',
  background:'#17624f',color:'white',cursor:'pointer',padding:'0 20px',minHeight:42,fontSize:14,fontWeight:560}
function Panel({pick}){
  const [state,update]=useState(null),[busy,setBusy]=useState(false),[error,warn]=useState('')
  const [custom,edit]=useState(false),[path,setPath]=useState('')
  const [switching,switchTo]=useState(false)
  useEffect(()=>{
    let alive=true
    query('/status').then(x=>{if(alive){update(x);if(x.ready&&x.failure)switchTo(true)}}).catch(e=>{if(alive)warn(e.message)})
    function message(e){
      if(e.origin===location.origin&&e.data?.kind==='zhapi:workspace'&&
        e.source===document.querySelector('iframe[data-zhapi-frame]')?.contentWindow)switchTo(true)
    }
    window.addEventListener('message',message)
    return()=>{alive=false;window.removeEventListener('message',message)}
  },[])
  useEffect(()=>{
    if(!state?.loading)return
    let active=true
    const job=setTimeout(()=>query('/status').then(v=>{
      if(active){update(v);if(v.ready&&v.failure)switchTo(true)}
    }).catch(e=>{if(active)warn(e.message)}),650)
    return()=>{active=false;clearTimeout(job)}
  },[state])
  async function choose(value){
    warn('');setBusy(true)
    try{
      const target=value??await pick()
      if(target===null)return
      if(typeof target!=='string'||!target.trim())throw Error('请选择本机文件夹')
      const next=await query('/deploy',{directory:target.trim()})
      update(next);switchTo(!!(next.ready&&next.failure))
    }catch(e){warn(e.message);edit(true)}
    finally{setBusy(false)}
  }
  if(state?.ready&&!switching)return <iframe title="扎啤工厂" data-zhapi-frame="" src={base+'/desk/'}
    allow="fullscreen" style={{height:'100%',width:'100%',border:0,display:'block',background:'#f7f8f6'}}/>
  const working=(busy||(!state&&!error)||state?.loading)&&!error
  return <div data-zhapi-setup="" style={{fontFamily:'system-ui,"Microsoft YaHei",sans-serif',height:'100%',boxSizing:'border-box',
    display:'grid',placeItems:'center',background:'radial-gradient(ellipse at 48% 78%,#e7eee7,transparent 64%),#f7f8f6',
    color:'#1d2c27',padding:'28px 16px',overflow:'auto'}}>
    <section style={{display:'grid',justifyItems:'center',textAlign:'center',gap:18,maxWidth:440,width:'100%'}}>
      <div style={{background:'#17624f',color:'#fffbdc',width:60,height:60,borderRadius:18,
        display:'grid',placeItems:'center',boxShadow:'0 12px 24px #20544721'}}><Icon size={37}/></div>
      <h1 style={{fontSize:26,letterSpacing:1,fontWeight:640,margin:0}}>扎啤工厂</h1>
      {working?<div role="status" style={{fontSize:14,color:'#53665e'}}>{state?.phase||'正在连接工作区'}</div>:<>
        <div style={{fontSize:14,color:'#62736b',overflowWrap:'anywhere'}}>{state?.root||'选择工作目录，自动部署到「扎啤工厂」'}</div>
        {(error||state?.failure)&&<div role="alert" style={{fontSize:13,color:'#994337',overflowWrap:'anywhere'}}>{error||state.failure}</div>}
        {custom&&<input autoFocus aria-label="目录路径" value={path} onChange={e=>setPath(e.target.value)} placeholder="本机目录"
          style={{width:'100%',border:'1px solid #c9d9ce',background:'#fff',color:'#1b372d',padding:12,borderRadius:10}}/>}
        <div style={{display:'flex',alignItems:'center',gap:12,flexWrap:'wrap',justifyContent:'center'}}>
          {switching&&<button style={{...button,background:'white',color:'#375346'}} onClick={()=>{warn('');switchTo(false)}}>返回工厂</button>}
          {state?.root&&!switching&&<button style={{...button,background:'white',color:'#375346'}} onClick={()=>choose(state.root)}>重试</button>}
          <button style={button} onClick={()=>choose(custom?path:undefined)}>{custom?'部署到此目录':switching?'切换目录':'选择目录'}</button>
        </div>
        <button style={{cursor:'pointer',fontSize:13,color:'#66796f',border:0,background:'none'}} onClick={()=>edit(!custom)}>{custom?'使用目录选择器':'输入路径'}</button>
      </>}
    </section>
  </div>
}
export function apply(ctx){
  const pick=()=>globalThis.__DSH_DIRECTORY_PICKER__?.pick?.()??ctx.uiWorkspace.pickDirectory()
  ctx.effect(()=>{
    const dispose=[
      ctx.slots.inject('sidebar.panellist',()=>ctx.slots.register({
        name:'sidebar.panellist',id,order:25,label:()=>'扎啤工厂'
      },Icon)),
      ctx.slots.inject('main',()=>ctx.slots.register({name:'main',key:id,inject:()=>({pick})},Panel))
    ]
    return ()=>dispose.reverse().forEach(fn=>fn())
  },'zhapi: 注册扎啤工厂')
}
