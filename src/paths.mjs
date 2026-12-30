import {access,mkdir,realpath,readFile,lstat,rename,writeFile,readdir,statfs} from 'node:fs/promises'
import {dirname,join,basename,resolve,isAbsolute,parse,delimiter} from 'node:path'
import {homedir} from 'node:os'
import {fileURLToPath} from 'node:url'
import {createHash,randomUUID} from 'node:crypto'
import {execFile} from 'node:child_process'
import {promisify} from 'node:util'
import {gunzip} from 'node:zlib'

const run=promisify(execFile),unzip=promisify(gunzip)
const lib=dirname(fileURLToPath(import.meta.url))
export const home=()=>join(process.env.DSH_HOME||join(homedir(),'.dsh'),'zhapi-factory')
export const sha=b=>createHash('sha256').update(b).digest('hex')
export async function exists(p){try{await access(p);return true}catch{return false}}
export async function safeDir(dir){
  if(!await exists(dir)){
    const parent=dirname(dir)
    if(parent===dir)throw Error('工作目录不可用')
    await safeDir(parent)
    try{await mkdir(dir)}catch(e){if(e.code!=='EEXIST')throw e}
  }
  const info=await lstat(dir)
  if(!info.isDirectory()||info.isSymbolicLink()||resolve(await realpath(dir)).toLowerCase()!==resolve(dir).toLowerCase())
    throw Error('请选择本地实体文件夹')
  return dir
}
export async function atomic(file,bytes){
  const tmp=file+'.new-'+randomUUID()
  if(!bytes.length)throw Error('文件为空')
  await writeFile(tmp,bytes,{flag:'wx'})
  if(sha(await readFile(tmp))!==sha(bytes))throw Error('写入校验失败')
  await rename(tmp,file)
}
export async function workspace(directory){
  if(typeof directory!=='string'||!isAbsolute(directory)||/^[/\\]{2}/.test(directory)||
    /[<>"|?*\x00-\x1f:]/.test(directory.slice(2))||directory.length>170)
    throw Error('请选择路径较短的本地目录')
  const source=resolve(directory)
  if(!await exists(source))throw Error('目录不存在')
  await safeDir(source)
  const mark='zhapi.workspace.json'
  const root=await safeDir(basename(source)==='扎啤工厂'||await exists(join(source,mark))?source:join(source,'扎啤工厂'))
  const marker=join(root,mark)
  if(await exists(marker)){
    const info=await lstat(marker)
    if(!info.isFile()||info.isSymbolicLink()||info.size>4096)throw Error('工作区标记无效')
    const old=JSON.parse(await readFile(marker,'utf8'))
    if(old.app!=='dsh-zhapi-factory'||old.format!==1)throw Error('该目录不是兼容的工厂工作区')
  }else{
    if((await readdir(root)).length)throw Error('该目录已包含其他文件，请另选空目录')
    await writeFile(marker,JSON.stringify({app:'dsh-zhapi-factory',format:1})+'\n',{flag:'wx'})
  }
  for(const name of ['.factory','待发布','已发布','制作','会话'])await safeDir(join(root,name))
  return root
}
export async function deployRuntime(root,bundle=lib){
  const packed=await readFile(join(bundle,'manifest.json'))
  const manifest=JSON.parse(packed)
  const archive=await readFile(join(bundle,'runtime.tar.gz'))
  if(sha(archive)!==manifest.sha256)throw Error('插件资源校验失败，请重新安装')
  const data=await unzip(archive,{maxOutputLength:48*1024*1024})
  const parent=await safeDir(join(root,'.factory','runtime'))
  const dir=await safeDir(join(parent,sha(packed).slice(0,16)))
  for(const [file,{offset,size,hash:digest}] of Object.entries(manifest.files)){
    if(file.split('/').some(x=>!x||x==='.'||x==='..'||/[\\:]/.test(x))||
       !Number.isSafeInteger(offset)||!Number.isSafeInteger(size)||offset<512||size<1||offset+size>data.length)
      throw Error('安装清单无效')
    const dest=join(dir,file)
    let folder=dir
    for(const part of file.split('/').slice(0,-1))folder=await safeDir(join(folder,part))
    if(await exists(dest)){
      const info=await lstat(dest)
      if(!info.isFile()||info.isSymbolicLink())throw Error('运行目录存在链接')
      if(sha(await readFile(dest))===digest)continue
    }
    const bytes=data.subarray(offset,offset+size)
    if(sha(bytes)!==digest)throw Error('安装包校验失败，请重新安装插件')
    await atomic(dest,bytes)
  }
  await atomic(join(parent,'active.json'),packed)
  return dir
}
export function childEnv(){
  const safe=/^(SystemRoot|ComSpec|windir|TEMP|TMP|HOME|PATHEXT|USERPROFILE|LOCALAPPDATA|APPDATA|ProgramData|ProgramFiles(?:\(x86\))?|ProgramW6432|NUMBER_OF_PROCESSORS|PROCESSOR_ARCHITECTURE|PATH|LANG|LC_ALL|HOMEDRIVE|HOMEPATH|USERNAME|PUBLIC|ALLUSERSPROFILE)$/i
  return Object.fromEntries(Object.entries(process.env).filter(([k])=>safe.test(k)))
}
const checkExe=async(path,args,verify)=>{
  if(!isAbsolute(path)||!await exists(path))return false
  try{
    const {stdout}=await run(path,args,{cwd:dirname(path),windowsHide:true,timeout:12000,env:childEnv()})
    return verify.test(stdout)
  }catch{return false}
}
async function find(names,args,check){
  for(const path of names)if(await checkExe(path,args,check))return path
  return null
}
const builds={
 ffmpeg:{archive:'9a037451895b21fbfe839d7c95ec2cb314d57ad2a682126b160f1feb1cbf432f',binary:'3256173f3f8bffd7df12227c68adf68025edb1832273a9530688a7bb1ed8edec',size:105423872},
 ffprobe:{archive:'7934af08d4f063a11c53fa09242c66b84437afd9dbd79b75546428a2173ca21d',binary:'f0d36ecbbdd3bcfac3efa078c96c7271c2e68b3810595552ac3b7f17e9a65c52',size:105221120}
}
export async function unpackTool(name,packed){
  const spec=builds[name]
  if(sha(packed)!==spec.archive)throw Error('工具包 SHA-256 校验失败')
  const tar=await unzip(packed,{maxOutputLength:110000000})
  for(let i=0;i+512<=tar.length;){
    const leaf=tar.toString('ascii',i,i+100).split('\0')[0]
    const length=parseInt(tar.toString('ascii',i+124,i+136),8)
    if(!Number.isFinite(length)||length<0||i+512+length>tar.length)break
    if(leaf==='package/bin/'+name+'.exe'){
      const exe=tar.subarray(i+512,i+512+length)
      if(length!==spec.size||sha(exe)!==spec.binary)break
      return exe
    }
    i+=512+Math.ceil(length/512)*512
  }
  throw Error('工具包内容不完整')
}
export async function provision(root,name,phase,signal){
  const folder=await safeDir(join(root,'.factory','tools'))
  const dest=join(folder,name+'.exe')
  if(await exists(dest)&&!(await lstat(dest)).isSymbolicLink()&&sha(await readFile(dest))===builds[name].binary)return dest
  const pkg=name+'-win32-x64',rel='/@seankit/'+pkg+'/-/'+pkg+'-9.0.2.tgz'
  for(const base of ['https://registry.npmmirror.com','https://registry.npmjs.org']){
    try{
      phase('下载 '+name)
      const res=await fetch(base+rel,{signal:AbortSignal.any([signal,AbortSignal.timeout(150000)])})
      if(!res.ok||!res.body)continue
      const chunks=[]
      let total=0
      for await(const chunk of res.body){
        total+=chunk.length
        if(total>43000000)throw Error('下载内容过大')
        chunks.push(chunk)
        phase('下载 '+name+' · '+(total/1048576).toFixed(1)+' MB')
      }
      phase('核验 '+name)
      const binary=await unpackTool(name,Buffer.concat(chunks))
      await atomic(dest,binary)
      return dest
    }catch{signal.throwIfAborted()}
  }
  throw Error('未能安装 '+name+'，请检查网络或将 FFmpeg 加入 PATH 后重试')
}
export async function tools(root,phase,signal){
  if(process.platform!=='win32')throw Error('当前版本支持 Windows 10 / 11 桌面版 DSH')
  const roots=[process.resourcesPath,join(dirname(process.execPath),'resources'),...[
    ...process.execArgv,...process.argv
  ].filter(f=>/[\\/]app\.asar[\\/]/.test(f)).map(f=>f.split(/[\\/]app\.asar[\\/]/)[0])]
  const deps=[...new Set(roots.filter(Boolean).map(r=>join(r,'runtime','primary-runtime','dependencies')))]
  const path=(process.env.PATH||'').split(delimiter).map(p=>p.replace(/^"|"$/g,'')).filter(p=>isAbsolute(p)&&p!==parse(p).root)
  const fromPath=name=>path.map(p=>join(p,name+'.exe')).filter(f=>!/\\Microsoft\\WindowsApps\\/i.test(f))
  const space=await statfs(root)
  if(space.bavail*space.bsize<512*1024*1024)throw Error('工作目录剩余空间不足 512 MB')
  phase('检查运行环境')
  const python=await find([...deps.map(p=>join(p,'python','python.exe')),...fromPath('python')],
    ['-I','-c','import sys,sqlite3;print(int(sys.version_info >= (3,11)))'],/^1/)
  const node=await find([...deps.map(p=>join(p,'node','bin','node.exe')),...fromPath('node')],
    ['--version'],/^v(?:2[2-9]|[3-9]\d)\./)
  if(!python||!node)throw Error('未找到 DSH 内置 Python 3.11+ 或 Node 22+，请修复桌面端运行环境')
  const edge=['ProgramFiles(x86)','ProgramFiles','LOCALAPPDATA'].map(k=>process.env[k]).filter(Boolean)
    .map(p=>join(p,'Microsoft','Edge','Application','msedge.exe'))
  if(!(await Promise.all(edge.map(exists))).some(Boolean))throw Error('请在本机安装 Microsoft Edge')
  const result={python,node}
  for(const key of ['ffmpeg','ffprobe']){
    const check=new RegExp('^'+key+' version (?:[6-9]|[1-9]\\d+)\\.')
    result[key]=await find(fromPath(key),['-version'],check)||await provision(root,key,phase,signal)
  }
  return result
}
