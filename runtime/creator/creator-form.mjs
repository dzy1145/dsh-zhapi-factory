/** Visible creator-centre controls only. Missing, ambiguous or changed controls fail closed. */
import {setTimeout as rest} from 'node:timers/promises'
import {UPLOAD, goto, visibleText, assertSession, trusted, until, check} from './creator-session.mjs'
import {compact, chinaMinute, scheduleMatches} from './creator-receipt.mjs'

const one=async (loc,reason)=>{
  check(await loc.count()===1,reason)
  return loc
}
const textChoice=(page,regex)=>page.getByText(regex).filter({visible:true})
async function choice(page,re,label,optional=false){
  // The current desktop editor uses labelled checkbox pairs with hidden tooltip text.
  const groups=page.locator('[class^="radio-"]:visible:has(input[type=checkbox]),label:visible:has(input[type=radio]),label:visible:has(input[type=checkbox])')
  const indexes=await groups.evaluateAll((els,pattern)=>els.map((el,i)=>{
    const test=new RegExp(pattern.source,pattern.flags)
    return el.querySelectorAll('input').length===1&&el.innerText.split('\n').some(t=>test.test(t.trim()))?i:-1
  }).filter(i=>i!==-1),{source:re.source,flags:re.flags})
  if(indexes.length===1)return groups.nth(indexes[0])
  const semantic=page.locator('label:visible,[role=radio]:visible,[role=switch]:visible,[role=checkbox]:visible')
    .filter({hasText:re})
  if(await semantic.count()===1)return semantic
  const labels=textChoice(page,re)
  const options=labels.and(page.locator(':not(button):not([role=button]):not(button *):not([role=button] *)'))
  if(optional&&!await options.count())return null
  return one(options,'无法确定'+label+'选项')
}
async function selected(locator){
  if(!locator||!await locator.count())return false
  return locator.evaluate(el=>{
    for(let d=0;d<5&&el;d++,el=el.parentElement){
      const own=el.matches('input[type="radio"],input[type="checkbox"]')
      const items=own?[el]:[...el.querySelectorAll('input[type="radio"],input[type="checkbox"],[role=radio],[role=switch],[role=checkbox]')]
      if(items.length>1)return false
      if(items.length===1){
        const i=items[0]
        if(i.checked||i.getAttribute('aria-checked')==='true')return true
        if('checked' in i)return false
      }
      if(el.getAttribute('aria-checked')==='true'||el.getAttribute('aria-selected')==='true'||
        el.getAttribute('data-state')==='checked'||/(?:^|[\s_-])(checked|selected|active)(?:[\s_-]|$)/i.test(el.className))return true
      if(el.tagName==='LABEL'&&el.control)return el.control.checked
    }
    return false
  })
}
async function pick(page,re,label){
  const option=await choice(page,re,label)
  check(await option.evaluate(el=>!el.closest('button[type="submit"],[type="submit"],[role="button"]')),
    label+'并非可核对的单选项')
  if(!await selected(option)){await option.click();await rest(200)}
  return option
}
async function findDate(page){
  const possible=page.locator('input:visible:not([type=hidden])')
  const matching=[]
  for(let i=0;i<await possible.count();i++){
    const field=possible.nth(i)
    const type=await field.getAttribute('type')
    const info=(await field.getAttribute('placeholder')||'')+' '+await field.inputValue()
    if(type==='datetime-local'||/选择.*(?:时间|日期)|20\d\d[-年/.]\d{1,2}[-月/.]\d{1,2}/.test(info))matching.push(field)
  }
  return matching.length===1?matching[0]:null
}
async function setPicker(page,input,str){
  const [date,time]=str.split(' ')
  const [year,month,day]=date.split('-')
  const [hour,minute]=time.split(':')
  await input.click()
  if(await input.isEditable()){
    const type=await input.getAttribute('type')
    await input.fill(type==='datetime-local'?str.replace(' ','T'):str)
    await input.press('Tab')
    await rest(350)
    if(scheduleMatches((await input.inputValue()).replace('T',' '),Date.parse(str.replace(' ','T')+'+08:00')))return
    await input.click()
  }
  const root=page.locator('.semi-datepicker:visible,.ant-picker-panel-container:visible,[class*="picker-panel"]:visible,[class*="date-picker-panel"]:visible,[class*="calendar-wrapper"]:visible')
  const calendar=await one(root,'日期控件已变化，请核实抖音定时')
  const dayCell=calendar.locator('[title="'+date+'"]:visible,[data-date="'+date+'"]:visible,[aria-label="'+date+'"]:visible')
  if(await dayCell.count()===1)await dayCell.click()
  else{
    const monthRe=new RegExp(year+'\\s*[年./-]\\s*0?'+Number(month)+'(?:月|\\D|$)')
    let shown=await calendar.innerText()
    if(!monthRe.test(shown)){
      const next=calendar.locator('[aria-label*="下一月"]:visible,[title*="下个月"]:visible,.semi-datepicker-navigation-right:visible,.ant-picker-header-next-btn:visible')
      await (await one(next,'无法确认定时月份')).click()
      shown=await calendar.innerText()
    }
    check(monthRe.test(shown),'定时月份未被选中')
    const days=calendar.locator('td:not([class*="disabled"]):not([class*="outside"]):visible, [role=gridcell]:not([aria-disabled=true]):visible, .semi-datepicker-day:not([class*="disabled"]):not([class*="out"]):visible')
      .filter({hasText:new RegExp('^0?'+Number(day)+'$')})
    await (await one(days,'该日期不可选')).click()
  }
  const cols=calendar.locator('.semi-timepicker-list:visible,.ant-picker-time-panel-column:visible,[role=listbox]:visible, [class*="time-picker-column"]:visible')
  if(await cols.count()<2){
    const timeBtn=calendar.getByText(/^(选择时间|时间|\d{2}:\d{2})$/).filter({visible:true})
    if(await timeBtn.count()===1)await timeBtn.click()
  }
  check(await cols.count()>=2,'无法确定小时和分钟')
  for(const [index,value] of [hour,minute].entries()){
    const item=cols.nth(index).getByText(new RegExp('^0?'+Number(value)+'$')).filter({visible:true})
    await (await one(item,'该时段不可选')).click()
  }
  const ok=calendar.getByText(/^(确定|确认|完成)$/).filter({visible:true})
  if(await ok.count()===1)await ok.click()
  else await input.press('Tab')
}
export async function setTiming(page,post){
  const native=post.mode==='native'
  const timed=await choice(page,/^定时发布$/,'定时发布',true)
  if(!native){
    const now=await pick(page,/^(立即发布|现在发布|即时发布)$/,'立即发布')
    check(await selected(now)&&!await selected(timed),'无法确认立即发布状态')
    return
  }
  check(timed,'当前账号未显示抖音定时发布')
  if(!await selected(timed))await pick(page,/^定时发布$/,'定时发布')
  const input=await until(()=>findDate(page),5500,'抖音没有可用的定时控件')
  await setPicker(page,input,chinaMinute(post.when))
  await rest(400)
  await verifyTiming(page,post)
}
export async function verifyTiming(page,post){
  const timed=await choice(page,/^定时发布$/,'定时发布',true)
  if(post.mode!=='native'){
    const now=await choice(page,/^(立即发布|现在发布|即时发布)$/,'立即发布')
    check(await selected(now)&&!await selected(timed),'发布时间已变化，已停止提交')
    return
  }
  check(post.when>Date.now()&&await selected(timed),'定时发布未选中，已停止提交')
  const input=await findDate(page)
  check(input&&scheduleMatches((await input.inputValue()).replace('T',' '),post.when),
    '抖音没有接受指定时间，请调整排期')
  const text=await visibleText(page)
  if(/支持\s*2\s*小时后及\s*14\s*天内/.test(text)){
    check(post.when>Date.now()+7200000&&post.when<=Date.now()+14*86400000,
      '当前抖音号的定时范围为 2 小时后至 14 天内')
  }
  check(!/时间不符合|时间不能|时间异常|时间不可|时间有误|不支持定时|定时发布失败|时间已过|请选择正确的时间/.test(text),'抖音不接受该定时时间')
}

const aiText=/^(?:作品)?(?:内容)?(?:由|含有|部分由|包含|含)?\s*AI\s*生成(?:内容|合成|或合成)?$/i
const declaration=/^(?:发文助手|发布助手|作者|作品|内容)?(?:自主声明|自助声明|内容声明|添加声明|作品声明|添加自主声明|作者声明)$/
async function declared(page){
  const option=await choice(page,aiText,'AI 声明',true)
  if(await selected(option))return true
  if(option&&await option.evaluate(el=>!!el.closest('[class*="select-selection"],[class*="select-content"],[class*="selectText-"],[class*="selected"],[class*="tag-"],[class*="chip-"]')))return true
  return !!await textChoice(page,/^(?:作者声明|已声明|自主声明|作品声明)[：:]\s*(?:内容由|作品含|含)?\s*AI\s*生成(?:内容)?$/i).count()
}
async function ensureAI(page){
  if(await declared(page))return
  let option=await choice(page,aiText,'AI 声明',true)
  if(!option){
    const opener=await choice(page,declaration,'自主声明',true)
    if(opener){
      const line=opener.locator('..')
      const control=line.locator('[role=combobox]:visible,[class*="select-trigger"]:visible,button:visible')
      if(await control.count()===1)await control.click()
      else await opener.click()
    }
    if(!await textChoice(page,aiText).count()){
      const empty=textChoice(page,/^(请选择声明|请选择自主声明|无声明|暂无声明|未选择声明|请选择内容声明|添加自主声明|添加作品声明)$/)
      if(await empty.count()===1)await empty.click()
    }
    option=await until(()=>choice(page,aiText,'AI 声明',true),4500,'未找到“内容由 AI 生成”声明，已停止投稿')
  }
  await option.click()
  const modal=page.locator('[role=dialog]:visible,.semi-modal:visible,.ant-modal:visible').filter({hasText:/声明/})
  if(await modal.count()===1){
    const accept=modal.getByRole('button',{name:/^(确定|确认|完成|保存)$/})
    if(await accept.count()===1)await accept.click()
  }
  if(await modal.count())await modal.first().waitFor({state:'hidden',timeout:4500})
  await until(()=>declared(page),3500,'未能核实 AI 声明，未提交')
}
async function publicOnly(page,change){
  const separate=await choice(page,/^不同时发布$/,'不同时发布',true)
  if(separate){
    if(change&&!await selected(separate))await separate.click()
    check(await selected(separate),'未能关闭向其他平台的同步，未提交')
  }
  const permissions=await choice(page,/^(公开|公开可见|所有人可见|所有人都可以看|所有人可看)$/,'公开可见',true)
  if(change&&permissions&&!await selected(permissions))await permissions.click()
  const text=await visibleText(page)
  check(await selected(permissions)||/(?:谁可以看|可见范围|权限设置)[：:\s]*(?:公开|所有人可见)/.test(text),
    '无法核实作品公开范围，未发布')
  const sync=page.getByText(/^(同步到|同步至|同时发布到|同步发布至).*(西瓜|头条|其他平台|火山|好友)/).filter({visible:true})
  for(let i=0;i<await sync.count();i++){
    const item=sync.nth(i)
    if(change&&await selected(item))await item.click()
    check(!await selected(item),'请关闭向抖音以外平台的同步')
  }
}
async function coverDialog(page){
  const suggestion=page.locator('[role=dialog]:visible').filter({hasText:/设置横封面获更多流量/})
  if(await suggestion.count()===1)return suggestion
  for(const s of ['.semi-modal-content','.semi-modal','[role=dialog]','.ant-modal','[class*="cover-modal"]']){
    const visible=page.locator(s+':visible').filter({hasText:/封面|视频帧|截取画面/})
    if(await visible.count()===1)return visible
  }
  return null
}
async function ensureCover(page){
  const open=textChoice(page,/^选择封面$/)
  for(let i=0;i<5;i++){
    let dialog=await coverDialog(page)
    if(!dialog){
      if(!await open.count())return
      const tile=page.locator('[class^="cover-"]:visible').filter({hasText:'选择封面'})
      const target=await tile.count()?tile.first():open.first()
      await target.evaluate(el=>el.scrollIntoView({block:'center',behavior:'instant'}))
      await target.click({timeout:4000}).catch(()=>check(false,'封面暂不可选，请核对视频处理状态'))
      dialog=await until(()=>coverDialog(page),5500,'未识别到封面编辑窗口')
    }
    await rest(900)
    const next=dialog.getByRole('button',{name:'设置横封面',exact:true})
    if(await next.count()===1&&/设置横封面获更多流量/.test(await dialog.innerText())){
      await next.click()
      await rest(800)
      continue
    }
    const thumbs=dialog.locator('[class*="frame"] img:visible')
    if(await thumbs.count())await thumbs.first().click().catch(()=>check(false,'视频帧不可选'))
    const done=dialog.getByRole('button',{name:/^(完成|确定|保存|确认|设置完成)$/})
    await (await one(done,'无法确认作品封面')).click().catch(()=>check(false,'封面尚未准备好'))
    await until(async()=>!!await page.locator('[role=dialog]:visible').filter({hasText:/设置横封面获更多流量/}).count()
      ||!await coverDialog(page),10000,'等待封面处理超时')
    await rest(400)
  }
  check(!await open.count()&&!await coverDialog(page),'仍有封面未设置，停止提交')
}
async function coverReady(page){
  const text=await visibleText(page)
  check(!/封面检测未通过|封面上传失败|封面不合规|封面生成失败/.test(text),'请核实抖音封面检测结果')
  if(await textChoice(page,/^选择封面$/).count())return false
  return !/双封面缺失|封面检测中|封面上传中|正在检测封面/.test(text)
}
async function verifyUpload(page){
  const text=await visibleText(page)
  assertSession(text)
  check(!/上传失败|视频异常|重新尝试上传|上传出错|转码失败|文件不符合|违规内容|限制发布|请重试上传/.test(text),
    '抖音未接收文件或检测异常，请到作品管理核对')
  // The footer always explains “如作品还在上传中，请勿关闭页面”, even after upload has finished.
  const inProgress=text.split('\n').some(line=>/^(?:视频)?(?:正在上传|上传中|上传进度|正在处理视频|视频处理中|上传剩余|转码中)(?:$|[\d.\s…：:%，,])/.test(line.trim()))
  return !inProgress&&
    (/视频素材已按原始分辨率上传|重新上传|更换视频|重新选择视频|上传成功|上传完成|更换作品/.test(text)||
    await page.locator('video:visible').evaluateAll(v=>v.some(x=>x.readyState>=1&&x.duration>0)))
}
async function fields(page){
  const title=page.locator('input[placeholder*="标题"]:visible,textarea[placeholder*="标题"]:visible,input[aria-label*="标题"]:visible')
  const body=page.locator('textarea[placeholder*="描述"]:visible,textarea[placeholder*="介绍"]:visible,[contenteditable="true"]:visible:not([aria-hidden=true])')
  return {title:await one(title,'找不到唯一的作品标题框'),body:await one(body,'找不到唯一的作品描述框')}
}
async function verifyCopy(page,post){
  const {title,body}=await fields(page)
  const caption=await body.evaluate(el=>'value' in el?el.value:el.innerText)
  check((await title.inputValue()).trim()===post.title&&compact(caption)===compact(post.caption),
    '作品标题或描述与投稿单不一致，已停止提交')
}
export async function uploadControl(page){
  await goto(page,UPLOAD)
  return until(async()=>{
    const text=await visibleText(page)
    assertSession(text)
    const loc=page.locator('input[type=file][accept*="video" i],input[type=file][accept*="mp4" i]')
    if(await loc.count()===1)return loc
    const alt=page.locator('input[type=file]')
    if(await alt.count()===1&&/上传视频|点击上传视频|视频投稿/.test(text))return alt
  },30000,'未找到抖音视频上传入口')
}
export async function prepare(page,post,file,phase,gate){
  phase('打开抖音投稿页')
  const input=await uploadControl(page)
  await gate('upload')
  trusted(page)
  await input.setInputFiles(file,{timeout:120000})
  await fillPost(page,post,phase)
}
export async function fillPost(page,post,phase){
  phase('等待高清视频处理')
  await until(()=>verifyUpload(page),600000,'上传超时，未执行发布',1200)
  if(await coverDialog(page))await ensureCover(page)
  phase('填写标题与描述')
  const {title,body}=await fields(page)
  if((await title.inputValue())!==post.title)await title.fill(post.title)
  if(compact(await body.evaluate(el=>'value' in el?el.value:el.innerText))!==compact(post.caption)){
    await body.click()
    await body.press('ControlOrMeta+a')
    await page.keyboard.insertText(post.caption)
    await rest(400)
  }
  await body.press('Escape')
  await title.click()
  await title.press('Escape')
  await rest(250)
  await verifyCopy(page,post)
  phase('核对封面与 AI 声明')
  await ensureCover(page)
  await until(()=>coverReady(page),65000,'抖音封面仍未就绪，未提交',900)
  const expand=textChoice(page,/^(展开更多设置|展开高级设置|高级设置|更多设置)$/)
  if(await expand.count()===1&&!await textChoice(page,aiText).count()&&!await textChoice(page,declaration).count())
    await expand.click()
  await publicOnly(page,true)
  await ensureAI(page)
  phase(post.mode==='native'?'核对抖音定时':'核对发布时间')
  await setTiming(page,post)
}
export async function checkReady(page,post){
  const submitButton=page.getByRole('button',{name:post.mode==='native'?/^(发布|定时发布|确认定时发布)$/:/^(发布|立即发布)$/}).filter({visible:true})
  check(await verifyUpload(page),'视频尚未处理完毕，请核对')
  check(await coverReady(page),'封面尚未通过检查，未提交')
  await verifyCopy(page,post)
  await verifyTiming(page,post)
  await publicOnly(page,false)
  check(await declared(page),'无法核实 AI 声明，未发布')
  await one(submitButton,'找不到唯一的发布按钮')
  check(await submitButton.isEnabled(),'发布按钮不可用，平台可能要求额外设置')
  trusted(page)
  return submitButton
}
