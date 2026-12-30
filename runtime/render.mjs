/** Isolated, network-free 3D renderer. Only allow-listed shot parameters reach the page. */
import {chromium} from './browser/index.mjs'
import {existsSync} from 'node:fs'
import {readFile,rename,stat} from 'node:fs/promises'
import {join} from 'node:path'
import {fileURLToPath} from 'node:url'
import {createInterface} from 'node:readline'
import {spawn} from 'node:child_process'
import {once} from 'node:events'
import {randomUUID} from 'node:crypto'

const stream=createInterface({input:process.stdin,crlfDelay:Infinity})
const send=obj=>process.stdout.write(JSON.stringify(obj)+'\n')
let child,browser,stopped=false
function cancel(){
  stopped=true
  if(child?.exitCode===null)child.kill()
  browser?.close().catch(()=>{})
}
stream.on('close',cancel)
process.stdout.on('error',cancel)
async function render({folder,encoder}){
  const plan=JSON.parse(await readFile(join(folder,'分镜.json'),'utf8'))
  if(!Number.isInteger(plan.frames)||plan.frames>5760||plan.frames<12||!plan.parts?.length)throw Error('分镜时长无效')
  const exe=['ProgramFiles(x86)','ProgramFiles','LOCALAPPDATA'].map(k=>process.env[k])
    .filter(Boolean).map(root=>join(root,'Microsoft','Edge','Application','msedge.exe')).find(existsSync)
  if(!exe)throw Error('需要 Microsoft Edge')
  const temp=join(folder,'render-'+randomUUID()+'.mp4')
  const final=join(folder,'成片.mp4')
  if(existsSync(final))throw Error('工程已有成片，请先核验')
  browser=await chromium.launch({executablePath:exe,headless:true,args:['--enable-webgl','--enable-gpu','--disable-background-timer-throttling']})
  const page=await browser.newPage({viewport:{width:1080,height:1920}})
  await page.route('**/*',route=>route.abort())
  page.on('pageerror',err=>process.stderr.write(err.message.slice(0,300)+'\n'))
  await page.addScriptTag({path:fileURLToPath(new URL('studio.js',import.meta.url))})
  const info=await page.evaluate(data=>window.zhapi.init(data),plan)
  if(info.width!==1080||info.height!==1920)throw Error('画幅尺寸异常')
  if(stopped)throw Error('已停止渲染')
  child=spawn(encoder,['-v','error','-nostdin','-n','-f','image2pipe','-framerate','24','-vcodec','mjpeg',
    '-threads','2','-i','pipe:0','-i',join(folder,'旁白.wav'),'-map','0:v:0','-map','1:a:0',
    '-filter:v','scale=iw:ih:in_range=full:out_range=tv:out_color_matrix=bt709,format=yuv420p,setsar=1',
    '-c:v','libx264','-threads','5','-preset',plan.quality==='精细'?'medium':'veryfast',
    '-crf',plan.quality==='精细'?'15':'18','-bf','3','-g','48','-r','24',
    '-color_primaries','bt709','-color_trc','bt709','-colorspace','bt709',
    '-c:a','aac','-b:a','160k','-ar','48000','-af','apad','-t',(plan.frames/24).toFixed(7),
    '-movflags','+faststart',temp],{stdio:['pipe','ignore','pipe'],windowsHide:true})
  let error='',dead=false
  const done=once(child,'close').then(([code])=>{dead=true;return code},e=>{error=e.message;dead=true;return 1})
  child.stderr.setEncoding('utf8')
  child.stderr.on('data',data=>{error=(error+data).slice(-640)})
  child.stdin.on('error',()=>{dead=true})
  let last=0
  for(let i=0;i<plan.frames;i++){
    if(stopped||dead)throw Error(error||'视频编码中断')
    const jpg=Buffer.from(await page.evaluate(f=>window.zhapi.draw(f),i),'base64')
    if(jpg.length<4096||jpg[0]!==255||jpg[1]!==216)throw Error('图形设备没有输出有效画面')
    if(!child.stdin.write(jpg)){
      await new Promise((ok,fail)=>{
        function clean(){child.stdin.off('drain',receive);child.stdin.off('close',gone)}
        function receive(){clean();ok()}
        function gone(){clean();fail(Error(error||'编码器已关闭'))}
        child.stdin.once('drain',receive);child.stdin.once('close',gone)
        if(child.stdin.destroyed)gone()
      })
    }
    if(Date.now()-last>750||i+1===plan.frames){send({type:'progress',frames:i+1});last=Date.now()}
  }
  child.stdin.end()
  send({type:'phase',text:'封装高清成片'})
  if(await done!==0||stopped)throw Error(error||'视频编码失败')
  if((await stat(temp)).size<16384||existsSync(final))throw Error('成片不完整或同名文件已存在')
  await rename(temp,final)
}
stream.once('line',async row=>{
  try{
    await render(JSON.parse(row))
    await browser.close()
    send({type:'complete'})
  }catch(e){
    send({type:'error',text:String(e.message).slice(0,370)})
  }finally{
    cancel()
    stream.close()
    process.stdin.unref?.()
  }
})
