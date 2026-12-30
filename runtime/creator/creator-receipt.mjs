/** Read the visible works list. A redirect, a toast or elapsed time is never a publication receipt. */
import {setTimeout as rest} from 'node:timers/promises'
import {MANAGE, goto, visibleText, assertSession, check, until} from './creator-session.mjs'

export const compact=s=>(s??'').replace(/[\s\u200b\ufeff]/g,'')
export const chinaMinute=ms=>new Date(ms+8*3600000).toISOString().slice(0,16).replace('T',' ')
const failed=/审核未通过|未通过审核|审核不通过|作品违规|已下架|已删除|发布失败|投稿失败|已退回|发布异常/
const scheduled=/定时发布|已定时|待发布|定时中|等待发布|预约发布|取消定时|定时作品/
const reviewing=/审核中|审核进行中|待审核|转码中|发布中|处理中|审核未完成|上传中|申诉中/
const published=/^(?:作品)?(?:已发布|发布成功|已公开)(?:$|[：:\s]|于)|^(?:发布于|发布时间[：:]?)\s*20\d\d|^20\d\d[-年/.][\d月日.\/:\s-]+\s*(?:发布|发表)$/m
const publicWork=/^(?:公开可见|所有人可见|公开)$/m
export function scheduleMatches(text,when){
  const date=chinaMinute(when)
  const normalized=text.replace(/[年/.]/g,'-').replace(/月/g,'-').replace(/日/g,' ')
    .replace(/[\u00a0 \t]+/g,' ')
  const times=[...normalized.matchAll(/(?:(20\d\d)-)?(\d{1,2})-(\d{1,2})\s+(\d{1,2}):(\d{2})(?!\d)/g)]
  return times.some(m=>[m[1]||date.slice(0,4),m[2].padStart(2,'0'),m[3].padStart(2,'0')].join('-')+
    ' '+m[4].padStart(2,'0')+':'+m[5]===date)
}
// The current creator-work-card uses an unlabelled past timestamp for public works.
// Require a matching submission window and two separate, stable observations.
function datedWork(stamp,post,at){
  if(!post.attempt)return null
  const t=stamp.trim().match(/^(?:(20\d\d)[年./-]\s*)?(\d{1,2})[月./-](\d{1,2})日?\s+(\d{1,2}):(\d{2})(?::\d\d)?$/)
  if(!t)return null
  const earliest=Math.max(post.attempt,post.when||0)
  const year=Number(chinaMinute(earliest).slice(0,4))
  for(const y of t[1]?[Number(t[1])]:[year,year+1]){
    const ms=Date.UTC(y,+t[2]-1,+t[3],+t[4]-8,+t[5])
    if(ms>at||ms<Math.floor(earliest/60000)*60000||ms>earliest+86400000)continue
    if(!scheduleMatches(stamp,ms))continue
    const observation={stamp:ms,seen:at}
    if(post.observation?.stamp===ms&&post.observation.seen<=at-30000)
      return {status:'published',matched:true}
    return {status:'submitted',observation}
  }
  return null
}
function matchingTitle(title,post){
  const display=compact(title),target=compact(post.title),caption=compact(post.caption)
  return display===target||display===target+caption||display===caption
}
export function classify(rows,post,at=Date.now()){
  const matches=rows.filter(row=>post.videoId?row.id===post.videoId:
    row.display?matchingTitle(row.display,post):row.text.split('\n').some(t=>matchingTitle(t,post)))
  if(matches.length!==1)return {status:'uncertain'}
  const {text:rowText,id,publish,display,hasStatus}=matches[0]
  // A story can literally be called “已发布” or “审核中”. Only read status from non-copy lines.
  const creative=new Set([post.title,post.caption,post.title+post.caption,...post.caption.split('\n')].map(compact))
  const text=publish??rowText.split('\n').map(t=>t.trim()).filter(t=>!creative.has(compact(t))).join('\n')
  if(post.videoId&&id!==post.videoId)return {status:'uncertain'}
  const out=id?{videoId:id}:{}
  if(failed.test(text))return {...out,status:'rejected'}
  if(scheduled.test(text)){
    if(post.mode==='native'&&scheduleMatches(text,post.when))
      return {...out,status:'scheduled',scheduledAt:post.when}
    return {...out,status:'uncertain'}
  }
  if(reviewing.test(text))return {...out,status:'review'}
  if(post.when>at||/仅自己|私密|部分可见|互关好友|朋友可见|草稿|非公开|修改中|未发布/.test(text))return {...out,status:'uncertain'}
  if(publish&&display&&!hasStatus&&compact(display).includes(compact(post.title))){
    const inferred=datedWork(publish,post,at)
    if(inferred)return {...out,...inferred}
  }
  const proof=id||compact(rowText).includes(compact(post.caption))
  if(proof&&(published.test(text)||(id&&publicWork.test(text))))
    return {...out,status:'published',matched:true}
  return {...out,status:'uncertain'}
}

export async function readRows(page,post){
  const text=await visibleText(page)
  assertSession(text)
  const cards=page.locator('[class*="creator-work-card__body-"]:visible')
  if(await cards.count()){
    const listed=await cards.evaluateAll((items,query)=>{
      const normal=t=>(t||'').replace(/[\s\u200b\ufeff]/g,'')
      const found=[]
      for(const item of items){
        const label=item.querySelector('[class*="creator-work-card__title-"]')
        const field=item.querySelector('[class*="creator-work-card__publish-"]')
        const display=label?.innerText||''
        if(!normal(display).includes(normal(query.title))&&normal(display)!==normal(query.caption))continue
        const publish=field?.innerText.trim()||''
        const hasStatus=!!field?.querySelector('button,[class^="status-"]')
        const link=item.querySelector('a[href*="/video/"]')?.href||''
        const id=link.match(/^https:\/\/(?:www\.)?douyin\.com\/video\/(\d{8,25})(?:$|[/?&#])/i)?.[1]||''
        found.push({text:display+'\n'+publish,display,publish,hasStatus,id})
      }
      return found
    },{title:post.title,caption:post.caption})
    return {rows:listed,found:listed.length>0}
  }
  // Scope each match to its own work. Never infer status from a neighbouring card or page header.
  const nodes=page.getByText(post.title,{exact:true}).filter({visible:true})
    .or(page.getByText(post.title+' '+post.caption,{exact:true}).filter({visible:true}))
  const rows=[]
  for(let i=0;i<Math.min(await nodes.count(),12);i++){
    const data=await nodes.nth(i).evaluate(el=>{
      let item=el, section=null
      for(let depth=0;item&&depth<10&&item!==document.body;depth++,item=item.parentElement){
        const t=(item.innerText||'').trim()
        if(t.length>3800)break
        const style=String(item.className||'')
        if(/^(LI|TR|ARTICLE)$/.test(item.tagName)||item.getAttribute('role')==='listitem'||
           /(?:video|work|content|card|manage)[_-]?(?:item|card|row|info)/i.test(style)||
           (/(?:作品数据|编辑作品|查看数据|删除作品|权限设置|更多操作|公开可见|已发布|定时发布|审核中|取消定时)/.test(t)&&t.includes('\n'))){
          section=item
          if(t.includes('\n')&&/(?:作品数据|编辑作品|查看数据|删除作品|权限设置|更多操作|公开可见|已发布|定时发布|审核中|取消定时)/.test(t))break
        }
      }
      if(!section)return null
      const links=[...section.querySelectorAll('a[href]')].map(a=>a.href)
      const ids=[...new Set(links.map(l=>l.match(/^https:\/\/(?:(?:www\.)?douyin\.com\/video\/|creator\.douyin\.com\/[^\s#]*[?&](?:item_id|aweme_id|vid)=)(\d{8,25})(?:$|[/?&#])/i)?.[1]).filter(Boolean))]
      if(ids.length>1||section.querySelectorAll('video').length>1)return null
      return {text:section.innerText,id:ids[0]||''}
    })
    if(data)rows.push(data)
  }
  return {rows,found:!!await nodes.count()||compact(text).includes(compact(post.title))}
}
export async function openManager(page){
  await goto(page,MANAGE)
  await until(async()=>{
    const text=await visibleText(page)
    assertSession(text)
    return /作品管理|内容管理|全部作品|暂无作品|还没有作品|作品搜索/.test(text)&&!/加载中\.\.\./.test(text)
  },35000,'作品管理未加载，无法核对投稿')
}
export async function works(page,post,preflight=false){
  await openManager(page)
  await rest(1450)
  const search=page.locator('input[placeholder*="作品"]:visible, input[placeholder*="标题"]:visible, input[placeholder*="搜索内容"]:visible')
  if(await search.count()===1){
    await search.fill(post.title)
    await search.press('Enter')
    await rest(1600)
  }
  let {rows,found}=await readRows(page,post)
  if(preflight){
    check(!found,'抖音已有同名作品，请在作品管理核实')
    return
  }
  if(!rows.length){
    await rest(2000)
    const again=await readRows(page,post)
    rows=again.rows
  }
  return classify(rows,post)
}
