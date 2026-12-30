import {readFile} from 'node:fs/promises'
import {join} from 'node:path'
import {atomic,deployRuntime,exists,home,safeDir,tools,workspace} from './paths.mjs'
import {launch} from './worker.mjs'

export const name='zhapi-factory'
export const inject=['webServer','llm']
const base='/api/zhapi-factory'
function send(res,status,obj){
  res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store',
    'X-Content-Type-Options':'nosniff','Cross-Origin-Resource-Policy':'same-origin'})
  res.end(JSON.stringify(obj))
}
export function local(req){
  const addr=req.socket?.remoteAddress?.replace(/^::ffff:/,'')
  if(!['127.0.0.1','::1'].includes(addr))return false
  if(!/^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/i.test(req.headers.host||''))return false
  if(req.headers.origin&&!['http://'+req.headers.host,'https://'+req.headers.host].includes(req.headers.origin))return false
  return ['none','same-origin',undefined].includes(req.headers['sec-fetch-site'])
}
async function body(req){
  if(!req.headers['content-type']?.startsWith('application/json'))throw Error('需要 JSON 请求')
  let count=0
  const parts=[]
  for await(const part of req){
    count+=part.length
    if(count>192*1024)throw Error('请求过长')
    parts.push(part)
  }
  return Buffer.concat(parts)
}
export function apply(ctx){
  let updateModels=()=>{}
  ctx.on('llm/models-updated',()=>updateModels())
  ctx.on('llm/adapters-updated',()=>updateModels())
  ctx.effect(()=>{
    const options=join(home(),'workspace.json')
    const life=new AbortController()
    let loaded=null,loading=true,phase='正在恢复工作区',failure='',root=''
    updateModels=()=>{void loaded?.refresh()}
    const status=()=>({root,loading,phase,ready:!!loaded&&!loading,failure})
    const start=async target=>{
      loading=true;failure=''
      try{
        if(loaded&&!await loaded.canSwitch())throw Error('还有在途任务，请先完成或取消本机计划')
        phase='检查工作目录'
        const next=await workspace(target)
        if(next.toLowerCase()===loaded?.root.toLowerCase())return
        const runtime=await tools(next,msg=>{phase=msg},life.signal)
        phase='部署制作组件'
        const dir=await deployRuntime(next)
        life.signal.throwIfAborted()
        phase='连接 DSH 模型'
        let worker
        worker=await launch({dir,root:next,runtime,llm:ctx.llm,signal:life.signal,onExit:()=>{
          if(loaded===worker){loaded=null;failure='工作进程已停止'}
        }})
        try{
          await safeDir(home())
          await atomic(options,JSON.stringify({root:next},null,2)+'\n')
        }catch(e){worker.finish();throw e}
        loaded?.finish()
        loaded=worker;root=next
      }catch(e){
        failure=e.code?'部署失败 · '+e.code:String(e.message||'启动失败').slice(0,260)
      }finally{loading=false;phase=''}
    }
    void (async()=>{
      try{
        if(!await exists(options)){loading=false;return}
        root=JSON.parse(await readFile(options,'utf8')).root
        if(!root||!await exists(join(root,'zhapi.workspace.json')))throw Error('原工作区不可用，请重新选择目录')
        await start(root)
      }catch(e){loading=false;failure='原工作区不可用，请重新选择目录'}
    })()
    const dispose=ctx.webServer.register({kind:'prefix',path:base,auth:'required',handler:async(req,res)=>{
      try{
        if(!local(req))return send(res,403,{error:'请从 DSH 本机窗口打开'})
        const url=new URL(req.url,'http://localhost')
        const path=url.pathname.slice(base.length)
        if(req.headers['x-zhapi-panel']==='1'){
          if(path==='/status'&&req.method==='GET')return send(res,200,status())
          if(path==='/deploy'&&req.method==='POST'){
            const data=JSON.parse((await body(req)).toString())
            if(loading)return send(res,409,{error:'正在恢复工作区'})
            void start(data.directory)
            return send(res,202,status())
          }
        }
        if(path.startsWith('/desk/')&&['POST','GET','HEAD'].includes(req.method)){
          if(!loaded||loading)return send(res,503,{error:'工厂正在启动，请重新打开'})
          const tail=path.slice(5)
          if(!/^\/(?:|app\.(?:css|js)|icon\.svg|api\/(?:state|meta|render|action|folder)|(?:movie|poster)\/[a-zA-Z0-9_-]+)$/.test(tail))
            return send(res,404,{error:'路径不存在'})
          return loaded.proxy(req,res,tail+url.search,req.method==='POST'?await body(req):null)
        }
        send(res,404,{error:'路径不存在'})
      }catch{if(!res.headersSent)send(res,400,{error:'本机请求无效'})}
    }})
    return ()=>{updateModels=()=>{};dispose();life.abort();loaded?.finish()}
  },'zhapi: 本机工作区')
}
