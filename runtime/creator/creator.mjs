/** Single-use job process. Only the local controller can acknowledge upload and submit. */
import {createInterface} from 'node:readline'
import {pathToFileURL} from 'node:url'
import {identify, manage, openBrowser, Stop, check, until, visibleText, assertSession} from './creator-session.mjs'
import {works, openManager} from './creator-receipt.mjs'
import {prepare, checkReady, uploadControl} from './creator-form.mjs'

async function submit(page,post,gate){
  await checkReady(page,post)
  await gate('commit')
  post.attempt=Date.now()
  const submitButton=await checkReady(page,post)
  // Exactly one attempt. An unexpected dialog or timeout is deliberately not retried.
  await submitButton.click({timeout:9000})
  return until(async()=>{
    const text=await visibleText(page)
    assertSession(text)
    if(/发布失败|提交失败|请先选择封面|必须选择封面|作品暂不可发布/.test(text))
      throw new Stop('抖音未确认发布，请在作品管理核实')
    if(new URL(page.url()).pathname.includes('/content/manage')||/发布成功|定时成功|成功设置定时|作品已提交|提交审核成功/.test(text))return true
    return false
  },35000,'未收到明确的投稿结果，请到作品管理核实')
}

export async function run(context,input,phase,gate){
  const {mode,account:expected,post}=input
  check(['login','account','manage','posting','lookup'].includes(mode),'未知抖音操作')
  const home=context.pages()[0]||await context.newPage()
  const account=await identify(home,expected,mode==='login',phase)
  if(mode==='manage'){
    check(expected&&account===expected,'作品管理账号不匹配',true)
    return manage(home,phase)
  }
  if(mode==='login'||mode==='account'){
    phase('核对视频上传入口')
    await uploadControl(home)
    phase('核对作品管理入口')
    await openManager(home)
    return {account}
  }
  check(expected&&account===expected,'未绑定正确的抖音账号',true)
  const page=await context.newPage()
  if(mode==='lookup'){
    phase('核对作品管理')
    return {account,...await works(page,post)}
  }
  phase('检查是否重复投稿')
  await works(page,post,true)
  const consent=async stage=>{
    if(stage==='commit'){
      phase('再次核对发布账号')
      await identify(home,account,false,phase)
    }
    await gate(stage)
  }
  await prepare(page,post,input.file,phase,consent)
  await submit(page,post,consent)
  phase('核实抖音回执')
  const receipt=await works(page,post)
  if(receipt.status==='uncertain'&&post.mode!=='native')return {account,status:'submitted'}
  return {account,...receipt}
}
async function main(){
  const write=event=>process.stdout.write(JSON.stringify(event)+'\n')
  const lines=createInterface({input:process.stdin,crlfDelay:Infinity})
  const pending=lines[Symbol.asyncIterator]()
  let context,final,step='启动浏览器'
  const phase=phase=>{step=phase;write({event:'phase',phase})}
  const gate=async stage=>{
    write({event:'gate',stage})
    const line=await pending.next()
    check(!line.done&&JSON.parse(line.value).allow===stage,'未获得投稿确认')
  }
  try{
    const first=await pending.next()
    check(!first.done,'缺少投稿任务')
    const input=JSON.parse(first.value)
    context=await openBrowser(input.directory,['login','manage'].includes(input.mode))
    lines.on('close',()=>{if(!final)void context.close().catch(()=>{})})
    phase(input.mode==='login'?'打开扫码登录':'连接创作者中心')
    const result=await run(context,input,phase,gate)
    final={event:'done',result}
  }catch(error){
    const reason=error instanceof Stop?error.message:
      step==='启动浏览器'?'无法启动发布浏览器，请关闭占用工厂专用目录的 Edge 窗口':
      /Target .*closed|page has been closed/.test(String(error))?'抖音窗口已关闭':
      /net::ERR_/.test(String(error))?'创作者中心网络异常，请检查连接':step+'未完成，请核对创作者中心页面'
    final={event:'error',message:reason,auth:error instanceof Stop&&!!error.auth}
  }finally{
    if(context)await context.close().catch(()=>{})
    lines.close()
  }
  write(final)
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url)await main()
