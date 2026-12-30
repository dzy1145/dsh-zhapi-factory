/** Synthetic, network-isolated creator pages. No account, media or request reaches Douyin. */
import assert from 'node:assert/strict'
import {mkdtemp, writeFile, rm} from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import {openBrowser,HOME,MANAGE,UPLOAD,accountIn,assertSession} from '../lib/runtime/creator/creator-session.mjs'
import {classify,chinaMinute,scheduleMatches,readRows} from '../lib/runtime/creator/creator-receipt.mjs'
import {run} from '../lib/runtime/creator/creator.mjs'

const dir=await mkdtemp(path.join(os.tmpdir(),'zhapi-dy-fixture-'))
const file=path.join(dir,'001 纸飞机.mp4')
const context=await openBrowser(path.join(dir,'test-profile'),false)
const account='TEST_6789'
const title='第001集 纸飞机'
const caption='下一个转弯 #扎啤小镇 #动画'
const when=(Math.floor(Date.now()/60000)+360)*60000
const post={title,caption,mode:'native',when}
const row=text=>({text:title+'\n'+caption+'\n'+text,id:'1234567890123456789'})
const meta='<meta charset="utf-8">'
function markup(){
  const covers=kind!=='native'?'':'<div id="both"><div class="cover-v" onclick="showVertical()">选择封面</div>'+
    '<div class="cover-h" onclick="showVertical()">选择封面</div></div>'+
    '<div id="cover" hidden role="dialog">设置竖封面<button type="button" onclick="promptCover()">完成</button>'+
    '<button type="button" onclick="horizontal()">设置横封面</button></div>'+
    '<div id="ask" hidden role="dialog">设置横封面获更多流量<button type="button" onclick="horizontal()">设置横封面</button></div>'+
    '<script>const el=id=>document.getElementById(id);function showVertical(){el("cover").hidden=false}'+
    'function promptCover(){el("ask").hidden=false}function horizontal(){el("ask").hidden=true;'+
    'el("cover").innerHTML=\'设置横封面<button type="button" onclick="finishCovers()">完成</button>\'}'+
    'function finishCovers(){el("cover").hidden=true;el("both").textContent="封面检测通过"}</script>'
  return meta+'<h1>发布视频</h1><input type=file accept="video/mp4" onchange="document.querySelector(\'section\').hidden=false">'+
    '<section hidden>更换视频<input placeholder="填写作品标题"><div contenteditable="true"></div>'+
    '<div>如作品还在上传中，请勿关闭页面。</div><div>视频素材已按原始分辨率上传</div>'+covers+
    '<label><input type=radio name=scope checked>公开</label><label><input type=radio name=scope>私密</label>'+
    '<label><input type=checkbox>同步到今日头条</label><label><input type=checkbox>内容由 AI 生成</label>'+
    '<label class="radio-first"><input type=checkbox name=t checked onchange="document.querySelector(\'#dt\').hidden=true">立即发布</label>'+
    '<label class="radio-second"><input type=checkbox name=t onchange="document.querySelector(\'#dt\').hidden=false;document.querySelector(\'.radio-first input\').checked=false">定时发布<span hidden>时间范围</span></label>'+
    '<p>支持2小时后及14天内的定时发布。</p>'+
    '<input id=dt hidden type=datetime-local><button onclick="go()">发布</button></section>'+
    '<script>function go(){const q=s=>document.querySelector(s);console.log(JSON.stringify({when:q("#dt").value,'+
    'title:q("[placeholder]").value,caption:q("[contenteditable]").innerText,ai:document.querySelectorAll("input[type=checkbox]")[1].checked}));'+
    'document.body.innerText="作品已提交"}</script>'
}
let submitted,clicks=0,gates=[],kind=''
try{
  await writeFile(file,'FAKE-BYTES',{flag:'wx'})
  assert.equal(accountIn('主页\n抖音号：'+account+'\n账号设置'),account)
  assert.equal(accountIn('抖音号：12***34'),'')
  assert.throws(()=>assertSession('扫码登录'),/重新连接/)
  assert.throws(()=>assertSession('请完成安全验证'),/安全验证/)
  assert(scheduleMatches(chinaMinute(when),when))
  assert(!scheduleMatches(chinaMinute(when-60000),when))
  assert.equal(classify([row('公开可见')],post).status,'uncertain')
  assert.equal(classify([row('公开可见 审核中')],{...post,when:0}).status,'review')
  assert.equal(classify([row('审核未通过')],post).status,'rejected')
  assert.equal(classify([row('已发布'),row('已发布')],{...post,when:0}).status,'uncertain')
  assert.equal(classify([row('已发布')],{...post,when:0,videoId:'10000000'}).status,'uncertain')
  assert.equal(classify([row('定时发布 '+chinaMinute(when+60000))],post).status,'uncertain')
  assert.equal(classify([row('定时发布 '+chinaMinute(when))],post).status,'scheduled')
  assert.equal(classify([row('公开可见')],{...post,when:0}).status,'published')
  assert.equal(classify([{text:'已发布\n'+caption+'\n无回执',id:'1234567890'}],
    {...post,title:'已发布',when:0}).status,'uncertain')
  assert.equal(classify([{text:title+'\n'+caption+'\n公开可见',id:''}],{...post,when:0}).status,'uncertain')
  assert.equal(classify([{text:title+'\n'+caption+'\n已发布',id:''}],{...post,when:0}).status,'published')
  const at=Date.parse('2027-01-01T00:03:10+08:00')
  const current={...post,attempt:at-5*60000,when:0}
  const live={display:title,publish:'01月01日 00:03',hasStatus:false,text:title+'\n01月01日 00:03',id:''}
  const initial=classify([live],current,at)
  assert.equal(initial.status,'submitted')
  const repeat={...current,observation:initial.observation}
  assert.equal(classify([live],repeat,at+1200).status,'submitted')
  assert.equal(classify([live],repeat,at+60000).status,'published')
  assert.equal(classify([{...live,publish:live.publish+' 私密'}],repeat,at+60000).status,'uncertain')
  assert.equal(classify([{...live,publish:'12月22日 11:05'}],repeat,at+60000).status,'uncertain')
  assert.equal(classify([{...live,hasStatus:true}],repeat,at+60000).status,'uncertain')
  console.log('账号、审核、拒绝、定时、重名与回执核对通过')
  context.on('console',msg=>{
    if(!msg.text().startsWith('{"when"'))return
    submitted=JSON.parse(msg.text())
    clicks++
  })
  await context.route('**/*',async route=>{
    const url=route.request().url()
    let body
    if(url===HOME)body=meta+'<div>抖音号：'+account+'</div><a>作品管理</a>'
    else if(url===MANAGE){
      const result=kind==='native'?'定时发布 '+chinaMinute(when):'公开可见'
      body=meta+'<h1>作品管理</h1>'+(submitted?'<article><div>'+submitted.title+'</div><div>'+submitted.caption+
        '</div><div>'+result+'</div><a href="https://www.douyin.com/video/1234567890123456789">查看数据</a></article>':'暂无作品')
    }else if(url===UPLOAD)body=markup()
    else return route.abort()
    return route.fulfill({status:200,contentType:'text/html',body})
  })
  const call=async (post,override={})=>run(context,{mode:'posting',account,file,post,...override},()=>{},async s=>gates.push(s))
  assert.deepEqual(await call(undefined,{mode:'account'}),{account})
  const list=await context.newPage()
  await list.goto(MANAGE)
  await list.setContent(meta+'<div class="creator-work-card__body-abc"><button class="creator-work-card__title-abc">'+
    title+'</button><div class="creator-work-card__publish-abc">01月01日 00:03</div></div>')
  assert.equal(classify((await readRows(list,repeat)).rows,repeat,at+60000).status,'published')
  await list.close()
  assert.deepEqual(gates,[])
  await assert.rejects(call(post,{account:'OTHER'}),/不一致/)
  assert.deepEqual(gates,[])
  for(kind of ['native','now']){
    const plan={...post,mode:kind,when:kind==='native'?when:0}
    gates=[];submitted=null
    const result=await call(plan)
    assert.deepEqual(gates,['upload','commit'])
    assert.equal(submitted.ai,true)
    assert.equal(submitted.title,title)
    assert.equal(submitted.caption,caption)
    assert.equal(submitted.when,kind==='native'?chinaMinute(when).replace(' ','T'):'')
    assert.equal(result.status,kind==='native'?'scheduled':'published')
    assert.equal(result.videoId,'1234567890123456789')
    console.log(kind==='native'?'抖音定时':'立即发布','页面填报、单次提交和作品管理回查通过')
  }
  gates=[]
  await assert.rejects(call(post),/同名作品/)
  assert.equal(clicks,2)
  assert.deepEqual(gates,[])
  console.log('重复作品未上传')
}finally{
  await context.close()
  assert(path.basename(dir).startsWith('zhapi-dy-fixture-')&&path.dirname(dir)===path.resolve(os.tmpdir()))
  await rm(dir,{recursive:true,force:true,maxRetries:4})
}
