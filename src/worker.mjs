import {createInterface} from 'node:readline'
import {spawn} from 'node:child_process'
import {request} from 'node:http'
import {randomBytes} from 'node:crypto'
import {join} from 'node:path'
import {childEnv} from './paths.mjs'
import {answer,catalog,resolveModel} from './model.mjs'

export async function launch({dir,root,runtime,llm,signal,onExit}){
  const pass=randomBytes(32).toString('hex')
  const child=spawn(runtime.python,['-I','-B','-u','-X','utf8',join(dir,'worker.py')],{
    cwd:dir,windowsHide:true,env:{...childEnv(),PYTHONUTF8:'1'},stdio:['pipe','pipe','pipe']
  })
  const life=new AbortController()
  const pending=new Map()
  const send=msg=>{if(child.stdin.writable)child.stdin.write(JSON.stringify(msg)+'\n')}
  let addr=null,stop=false
  const finish=()=>{
    if(stop)return
    stop=true
    life.abort()
    child.stdin.end()
    const timer=setTimeout(()=>{if(child.exitCode==null)child.kill()},8000)
    timer.unref()
  }
  signal.addEventListener('abort',finish,{once:true})
  child.on('exit',()=>{
    life.abort()
    signal.removeEventListener('abort',finish)
    if(!stop&&addr)onExit()
  })
  child.stdin.on('error',()=>{})
  child.stderr.resume()
  const stream=createInterface({input:child.stdout})
  const ready=new Promise((resolve,reject)=>{
    const fail=()=>reject(Error('工厂进程无法启动，请检查工作目录与运行环境'))
    child.once('error',fail)
    child.once('exit',fail)
    const timeout=setTimeout(fail,40000)
    timeout.unref()
    stream.on('line',async line=>{
      let message
      try{message=JSON.parse(line)}catch{return}
      const {kind,ticket}=message
      if(kind==='ready'&&Number.isInteger(message.port)&&message.port>0&&message.port<=65535){
        clearTimeout(timeout)
        addr='http://127.0.0.1:'+message.port
        return resolve()
      }
      if(kind==='error')return reject(Error(String(message.error).slice(0,250)))
      if(kind==='cancel')return pending.get(ticket)?.abort()
      if(kind!=='model'||!ticket||pending.has(ticket))return
      const ctl=new AbortController()
      pending.set(ticket,ctl)
      try{
        const text=await answer(llm,message,AbortSignal.any([life.signal,ctl.signal,AbortSignal.timeout(480000)]))
        send({ticket,text})
      }catch(e){
        const error=/^(DSH |回复已达到|模型输入|模型回复)/.test(e.message)?e.message:'DSH 模型调用中断，请检查模型设置并重试'
        send({ticket,error})
      }finally{pending.delete(ticket)}
    })
  })
  // A slow model directory must not prevent opening local production and the film library.
  let epoch=0
  async function refresh(){
    const current=++epoch
    try{
      const routes=await catalog(llm)
      if(!stop&&current===epoch){
        const pick=routes.length?resolveModel(routes,'自动').key:''
        send({kind:'models',models:routes.map(x=>x.key),pick})
      }
    }catch{/* Retain the previous selection while DSH is reconnecting. */}
  }
  try{
    signal.throwIfAborted()
    send({pass,root,runtime})
    void refresh()
    await ready
  }catch(e){finish();throw e}
  return {
    root,finish,refresh,
    async canSwitch(){
      const r=await fetch(addr+'/internal/idle',{headers:{'X-Zhapi-Host':pass},signal:AbortSignal.timeout(4000)})
      if(!r.ok)return false
      return (await r.json()).idle
    },
    proxy(req,res,path,body){
      const {headers}=req
      const safe={'X-Zhapi-Host':pass}
      for(const field of ['range','x-factory','content-type'])if(typeof headers[field]==='string')safe[field]=headers[field]
      if(body)safe['Content-Length']=body.length
      const upstream=request(addr+path,{method:req.method,headers:safe},reply=>{
        for(const [name,value] of Object.entries(reply.headers)){
          if(value!==undefined&&!['connection','transfer-encoding','keep-alive','set-cookie','server'].includes(name))
            res.setHeader(name,value)
        }
        res.statusCode=reply.statusCode
        reply.on('error',()=>res.destroy())
        reply.pipe(res)
      })
      upstream.on('error',()=>{
        if(!res.headersSent){res.writeHead(503,{'Content-Type':'application/json'});res.end(JSON.stringify({error:'工厂已离线，请重新打开'}))}
        else res.destroy()
      })
      res.on('close',()=>upstream.destroy())
      upstream.end(body)
    }
  }
}
