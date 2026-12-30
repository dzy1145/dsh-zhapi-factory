import {build} from 'esbuild'
import {readFile,writeFile,mkdir,cp,rename,readdir,stat} from 'node:fs/promises'
import {join,dirname,resolve} from 'node:path'
import {fileURLToPath} from 'node:url'
import {randomUUID} from 'node:crypto'
import {archiveOf} from './archive.mjs'
import {notices} from './notices.mjs'

const root=fileURLToPath(new URL('../',import.meta.url))
process.chdir(root)
const pkg=JSON.parse(await readFile('package.json','utf8'))
const staging=resolve('.tmp','build-'+randomUUID())
await mkdir(staging,{recursive:true})
const common={bundle:true,charset:'utf8',legalComments:'eof',target:'es2022',
  define:{'process.env.NODE_ENV':'"production"',__VERSION__:JSON.stringify(pkg.version)}}
await build({...common,entryPoints:['src/index.mjs'],format:'esm',platform:'node',outfile:join(staging,'index.js')})
await build({...common,entryPoints:['src/client.jsx'],format:'cjs',platform:'browser',jsx:'automatic',
  external:['react','react/jsx-runtime'],outfile:join(staging,'client.js'),
  banner:{js:'window.__ModuleLoader__.load({id:'+JSON.stringify(pkg.name)+',factory:(require)=>{const module={exports:{}};const exports=module.exports;'},
  footer:{js:'return module.exports;}});'}})
const payload=join(staging,'runtime')
await mkdir(payload,{recursive:true})
await cp('icon.svg',join(payload,'icon.svg'))
await cp('runtime',payload,{recursive:true,filter:src=>!/(?:\.bak-|__pycache__|\.pyc$)/.test(src)})
for(const file of ['lib','index.js','index.mjs','browsers.json','LICENSE','NOTICE','ThirdPartyNotices.txt','package.json']){
  await cp(join('node_modules','playwright-core',file),join(payload,'browser',file),{
    recursive:true,filter:src=>!/[\\/]lib[\\/](?:tools|vite)(?:[\\/]|$)/.test(src)
  })
}
await cp('web/index.html',join(payload,'web','index.html'))
const scene=await build({...common,metafile:true,entryPoints:['scene/film.js'],format:'iife',platform:'browser',minify:true,
  outfile:join(payload,'studio.js')})
const web=await build({...common,metafile:true,entryPoints:['web/main.tsx'],bundle:true,format:'esm',minify:true,
  outfile:join(payload,'web','app.js')})
async function tree(dir){
  const list=[]
  for(const item of await readdir(dir,{withFileTypes:true})){
    if(item.isSymbolicLink())throw Error('构建目录中不允许链接')
    if(item.isDirectory())list.push(...(await tree(join(dir,item.name))).map(x=>item.name+'/'+x))
    else list.push(item.name)
  }
  return list.sort()
}
await notices([scene,web])
const inputs={}
for(const file of await tree(payload))inputs[file]=await readFile(join(payload,file))
const {archive,manifest}=archiveOf(inputs,pkg.version)
await writeFile(join(staging,'runtime.tar.gz'),archive)
await writeFile(join(staging,'manifest.json'),JSON.stringify(manifest,null,2)+'\n')
for(const name of ['client.js','index.js','manifest.json']){
  if((await stat(join(staging,name))).size<100)throw Error(name+' 构建不完整')
}
try{await rename('lib',join(dirname(staging),'old-'+randomUUID()))}catch(e){if(e.code!=='ENOENT')throw e}
await rename(staging,'lib')
console.log(pkg.name,pkg.version,Object.keys(manifest.files).length,'个运行文件')
