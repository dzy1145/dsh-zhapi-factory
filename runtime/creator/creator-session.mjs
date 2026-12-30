/** The browser owns the login. Only the displayed public Douyin handle crosses this boundary. */
import {chromium} from '../browser/index.mjs'
import {existsSync} from 'node:fs'
import path from 'node:path'
import {setTimeout as rest} from 'node:timers/promises'

export const ORIGIN='https://creator.douyin.com'
export const HOME=ORIGIN+'/creator-micro/home'
export const UPLOAD=ORIGIN+'/creator-micro/content/upload'
export const MANAGE=ORIGIN+'/creator-micro/content/manage'
export const loginText=/扫码登录|验证码登录|密码登录|登录后继续|登录已过期/
export const challengeText=/请完成[下列以下]*验证|拖动滑块|安全验证|请按提示验证|滑动验证|异常访问|请使用抖音.*验证/
export class Stop extends Error {
  constructor(message,auth=false){super(message);this.auth=auth}
}
export function check(value,msg,auth=false){if(!value)throw new Stop(msg,auth)}
export function trusted(page) {
  const url=new URL(page.url())
  check(url.origin===ORIGIN&&!url.username&&!url.password,'已离开抖音创作者中心，操作中止')
}
export async function visibleText(page){
  trusted(page)
  return await page.locator('body').innerText({timeout:6500})
}
export function assertSession(text) {
  check(!loginText.test(text),'登录已失效，请重新连接抖音',true)
  check(!challengeText.test(text),'需要本人在抖音完成安全验证，请重新连接',true)
}
export function accountIn(text){
  const handle=text.match(/(?:^|[\s｜|])(?:抖音号|抖音[ ]?ID)[ \t]*[：:]?\s*([a-zA-Z0-9_.-]{2,60})(?![\w*•])/im)
  return handle?.[1]||''
}
export async function until(tryOnce,ms,reason,gap=400){
  const end=Date.now()+ms
  do {
    const value=await tryOnce()
    if(value)return value
    await rest(gap)
  }while(Date.now()<end)
  throw new Stop(reason)
}
export async function goto(page,url){
  check([HOME,UPLOAD,MANAGE].includes(url),'创作者中心地址不正确')
  await page.goto(url,{waitUntil:'domcontentloaded',timeout:50000})
  trusted(page)
}
export async function openBrowser(directory,interactive){
  const exe=['ProgramFiles(x86)','ProgramFiles','LOCALAPPDATA'].map(k=>process.env[k])
    .filter(Boolean).map(root=>path.join(root,'Microsoft','Edge','Application','msedge.exe')).find(existsSync)
  check(exe,'未找到 Microsoft Edge')
  const context=await chromium.launchPersistentContext(directory,{
    executablePath:exe,headless:!interactive,viewport:interactive?null:{width:1536,height:960},
    locale:'zh-CN',timezoneId:'Asia/Shanghai',acceptDownloads:false,
    chromiumSandbox:true,args:['--no-first-run','--no-default-browser-check','--window-size=1280,900']
  })
  context.setDefaultTimeout(6500)
  return context
}
export async function identify(page,expected,interactive,phase){
  await goto(page,HOME)
  const end=Date.now()+(interactive?570000:38000)
  let notified=false,readyAt=0,hovered=false,settings=false
  while(!page.isClosed()&&Date.now()<end){
    let text=''
    try{text=await visibleText(page)}catch(error){
      if(error instanceof Stop)throw error
      await rest(450);continue
    }
    if(loginText.test(text)||challengeText.test(text)){
      if(!interactive)assertSession(text)
      if(!notified){phase('等待抖音扫码或验证');notified=true}
      readyAt=0
    } else if(/作品管理|发布作品|内容管理|粉丝管理|发布视频|创作灵感|数据中心|抖音号/.test(text)) {
      if(!readyAt){readyAt=Date.now();phase('核对抖音号')}
      const handle=accountIn(text)
      if(handle){
        check(!expected||handle===expected,'登录的抖音号与绑定账号不一致',true)
        return handle
      }
      if(!hovered&&Date.now()-readyAt>2800){
        const avatar=page.locator('header [class*="avatar"]:visible, [class*="header"] [class*="avatar"]:visible, [class*="user-avatar"]:visible').first()
        if(await avatar.count())await avatar.hover({timeout:1800}).catch(()=>{})
        hovered=true
      }
      if(!settings&&Date.now()-readyAt>6500){
        const accountLink=page.getByText(/^(账号信息|帐号信息|账号设置|帐号设置|个人信息)$/).filter({visible:true})
        if(await accountLink.count()===1)await accountLink.click({timeout:2200}).catch(()=>{})
        settings=true
      }
      if(Date.now()-readyAt>19000)throw new Stop('页面未显示可核对的抖音号，请在创作者中心检查账号信息',true)
    }
    await rest(550)
  }
  throw new Stop(page.isClosed()?'登录窗口已关闭':'等待登录超时，请重新连接抖音',true)
}
export async function manage(page,phase){
  await goto(page,MANAGE)
  phase('作品管理已打开')
  await page.waitForEvent('close',{timeout:1710000}).catch(()=>{})
  return {}
}
