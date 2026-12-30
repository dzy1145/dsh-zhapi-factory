import {useEffect, useState} from 'react'
import {CalendarClock, Check, ChevronLeft, ChevronRight, CircleCheck, Clock3, ExternalLink, Film,
  FolderOpen, LoaderCircle, Pencil, Plus, QrCode, RotateCw, Send, Settings2, Square, SquareCheck, Trash2, Unlink, UserRoundPlus, X} from 'lucide-react'
import {toast} from 'sonner'
import {DouyinMark} from './flow'
import {Chip, Clock, command, duration, Field, folder, getCard, getNode, IconButton, pad, PanelFrame,
  Submit, Toggle, useControl} from './ui'
import type {Card, Mode, Post, State} from './ui'

const DAY=86400000,MIN=60000
const nativeWindow=14*DAY-MIN
const modeNames:Record<Mode,string>={native:'抖音定时',local:'本机定时',now:'立即发布'}
const states:Record<Post['status'],string>={
  queued:'待提交',uploading:'上传中',submitting:'提交中',scheduled:'抖音已定时',submitted:'已提交',review:'抖音审核中',
  uncertain:'待核实',rejected:'未通过审核',error:'需处理',cancelled:'已取消',published:'已发布'
}
const available=(c:Card)=>['ready','receipt','published'].includes(c.state)
const sent=(c:Card)=>c.post?.status==='published'
const editable=(c:Card)=>available(c)&&(!c.post||['queued','cancelled','error'].includes(c.post.status))
const pending=(c:Card)=>available(c)&&(!c.post||['cancelled','error'].includes(c.post.status))
const issue=(c:Card)=>!!(c.fileIssue||c.publishIssue||c.post?.error||c.post?.status==='rejected')
const dateValue=(ms:number)=>new Date(ms+8*3600000).toISOString().slice(0,16)
const toMs=(s:string)=>s?Date.parse(s+':00+08:00'):0
const dayKey=(ms:number)=>dateValue(ms).slice(0,10)
const dateLabel=(ms:number)=>dateValue(ms).slice(5).replace('T',' ').replace('-','/')
const shortDate=(ms:number)=>dayKey(ms).slice(5).replace('-','/')
const timing=(post:Post)=>post.when?dateLabel(post.when):post.verified?dateLabel(post.verified):'立即发布'
function heading(c:Card){
  return c.state==='archiving'&&!sent(c)?'归档中':
    !c.post?'待发布':c.post.status==='queued'&&c.post.mode==='local'?'本机已排期':states[c.post.status]
}
function expand(template:string,c:Card){
  return template.replace(/\{(标题|编号|设定)\}/g,(_,k)=>k==='标题'?c.story.title:k==='编号'?pad(c.number!):c.story.rule)
}
function route(state:State){
  return getNode(state,'out')?.enabled&&getNode(state,'douyin')?.enabled&&
    state.edges.some(e=>e.source==='out'&&e.target==='douyin'&&e.enabled)
}
function slot(state:State,mode:Mode,used:Set<number>){
  const min=Date.now()+(mode==='native'?150:1)*MIN
  const options=[...state.publishing.slots].sort()
  for(let day=0;day<=365;day++)for(const time of options){
    const ms=toMs(dayKey(min+day*DAY)+'T'+time)
    if(ms>=min&&!used.has(ms)){used.add(ms);return dateValue(ms)}
  }
  return ''
}
function ModePick({mode,change}:{mode:Mode;change:(v:Mode)=>void}){
  return <div className="segmented full dy-mode">{(['now','native','local'] as Mode[]).map(k=>
    <button key={k} type="button" aria-pressed={k===mode} onClick={()=>change(k)}>{modeNames[k]}</button>)}</div>
}
export function AddAccount(){
  const {apply,pending,open}=useControl()
  const [alias,setAlias]=useState('')
  async function add(login:boolean){
    if(await apply({action:'dyAdd',alias:alias.trim(),login},'已添加账号'))open(null)
  }
  return <PanelFrame title="添加抖音账号" small submit={()=>void add(true)} footer={<>
    <button type="button" className="btn clear" disabled={pending} onClick={()=>void add(false)}>稍后连接</button>
    <div className="grow"/><Submit><QrCode size={16}/>扫码连接</Submit></>}>
    <Field title="账号备注"><input aria-label="账号备注" value={alias} maxLength={24} autoFocus
      onChange={e=>setAlias(e.target.value)}/></Field>
  </PanelFrame>
}

function AccountBar(){
  const {state,apply,open,pending}=useControl()
  const list=Object.values(state.accounts).filter(a=>!a.removed)
  useEffect(()=>{
    const selected=document.querySelector('.dy-accounts [aria-pressed="true"]') as HTMLElement|null
    if(selected?.parentElement)selected.parentElement.scrollLeft=Math.max(0,selected.offsetLeft-24)
  },[state.accountId])
  return <div className="dy-accounts">
    <div role="group" aria-label="发布账号">
      {list.map((a,i)=>{
        const current=state.accountId===a.id
        const busy=Object.values(state.jobs).some(j=>j.accountId===a.id)
        const bad=a.error||a.blocked||state.cards.some(c=>c.posts?.[a.id]?.error||c.publishIssues?.[a.id])
        const label=a.alias||(a.account?'@'+a.account:'账号 '+(i+1))
        return <button key={a.id} type="button" aria-label={label} aria-pressed={current} disabled={pending}
          title={a.account?'@'+a.account:label} onClick={()=>{if(!current)void apply({action:'dySelect',target:a.id})}}>
          {busy?<LoaderCircle size={13} className="spin"/>:<i className={'led '+(bad?'bad':a.connected?'':'dim')}/>}
          <span>{label}</span>{a.auto&&<CalendarClock size={14} aria-label="新片自动发布"/>}
        </button>
      })}
    </div>
    <button type="button" className="btn compact" onClick={()=>open({kind:'account'})}><UserRoundPlus size={15}/>添加账号</button>
  </div>
}

function Account({compact=false}:{compact?:boolean}){
  const {state,apply,pending:busy}=useControl()
  const p=state.publishing
  const job=state.jobs.douyin
  const working=!!job||busy
  const login=job?.kind==='login'
  return <div className={'dy-account'+(compact?' compact':'')}>
    <div className="dy-id">
      <span className="dy-brand"><DouyinMark size={24}/><i className={p.connected?'ok':''}/></span>
      <div><strong>{p.account?'@'+p.account:p.alias||'抖音创作者中心'}</strong>
        <small>{login?job.phase:p.connected?'已连接 · '+dateLabel(p.verified):p.account?'需重新登录':'未连接'}</small></div>
    </div>
    <div className="row">
      {p.account&&<IconButton label="核对抖音号" disabled={working} onClick={()=>void apply({action:'dyAccount'})}>
        <RotateCw size={16} className={job?.kind==='account'?'spin':''}/></IconButton>}
      {!p.connected?<button className="btn primary" type="button" disabled={working} onClick={()=>void apply({action:'dyLogin'})}>
        {login?<LoaderCircle size={16} className="spin"/>:<QrCode size={16}/>}{login?'等待登录':p.account?'重新连接':'连接抖音'}</button>:
        <button className="btn" type="button" disabled={working} onClick={()=>void apply({action:'dyManage'})}>
          <ExternalLink size={15}/>作品管理</button>}
    </div>
  </div>
}
function LiveStatus(){
  const {state,apply}=useControl()
  const job=state.jobs.douyin
  const n=getNode(state,'douyin')!
  const active=job?.card?getCard(state,job.card):null
  if(job)return <div className="live-writing">
    <LoaderCircle size={15} className="spin"/>{active?active.story.title+' · ':''}{job.phase}
    <div className="grow"/><Clock since={job.start}/>
    {active?.post?.status!=='submitting'&&<button type="button" className="link danger-text"
      onClick={()=>void apply({action:'stop',id:'douyin',job:job.id})}>{job.kind==='manage'?'关闭窗口':'停止'}</button>}
  </div>
  if(n.blocked)return <div className="warning">
    <span>后续投稿已暂停{n.error?' · '+n.error:''}</span><div className="grow"/>
    <button type="button" className="btn compact" onClick={()=>void apply({action:'unblock',id:n.id},'已恢复投稿')}>恢复投稿</button>
  </div>
  const problem=state.publishing.error||n.error
  return problem?<div className="warning">{problem}</div>:null
}
export function PublishNode(){
  const {state,go,open}=useControl()
  return <>
    <Account compact/>
    <div className="dy-node-controls">
      <button type="button" className="btn" onClick={()=>open({kind:'rules'})}><Settings2 size={15}/>发布规则</button>
      <button type="button" className="btn primary" onClick={()=>go('publish')}>发布台<ChevronRight size={15}/></button>
    </div>
    {state.publishing.connected&&<small>{getNode(state,'douyin')?.review?'逐片确认':'新片自动发布'} · {modeNames[state.publishing.mode]}</small>}
  </>
}
function Calendar({items,date,choose}:{items:Card[];date:string;choose:(s:string)=>void}){
  const [step,move]=useState(0)
  const [today,tick]=useState(Date.now())
  useEffect(()=>{const id=setInterval(()=>tick(Date.now()),MIN);return()=>clearInterval(id)},[])
  const start=today+step*DAY
  const points=items.map(c=>c.post!.when||c.post!.verified||c.post!.created)
  return <div className="dy-week">
    <div className="row spread dy-calendar-head">
      <div className="row">
        <h3>{dayKey(start).slice(0,4)}年{Number(dayKey(start).slice(5,7))}月</h3><small>北京时间</small>
      </div>
      <div className="row">
        <button className="link" onClick={()=>{move(0);choose('')}}>今天</button>
        <IconButton label="前一周" onClick={()=>{move(step-7);choose('')}}><ChevronLeft size={16}/></IconButton>
        <IconButton label="后一周" onClick={()=>{move(step+7);choose('')}}><ChevronRight size={16}/></IconButton>
      </div>
    </div>
    <div className="dy-days" key={step}>{Array.from({length:7},(_,i)=>{
      const ms=start+i*DAY,k=dayKey(ms)
      const times=points.filter(t=>dayKey(t)===k).sort((a,b)=>a-b)
      const weekday='日一二三四五六'[new Date(ms+8*3600000).getUTCDay()]
      return <button key={k} aria-pressed={k===date} aria-label={k} onClick={()=>choose(k===date?'':k)}
        className={k===dayKey(today)?'today':''}>
        <span><small>周{weekday}</small><strong>{k.slice(-2)==='01'?shortDate(ms):k.slice(-2)}</strong></span>
        <div>{times.length?<><i/>{dateValue(times[0]).slice(11)}{times.length>1?' +'+(times.length-1):''}</>:<i className="dy-line"/>}</div>
      </button>
    })}</div>
  </div>
}
export function PublishDesk({start='ready'}:{start?:string}){
  const {state,go,open}=useControl()
  const p=state.publishing
  const manual=getNode(state,'douyin')!.review
  const [selected,pick]=useState<string[]>([])
  const [tab,filter]=useState(start||'ready')
  const [date,choose]=useState('')
  const films=state.cards.filter(c=>['ready','receipt','archiving','published'].includes(c.state))
    .sort((a,b)=>(a.number||0)-(b.number||0))
  const plans=films.filter(c=>c.post&&!['cancelled','error'].includes(c.post.status))
  const sections:Record<string,Card[]>={ready:films.filter(pending),sent:films.filter(sent),
    issues:films.filter(issue),planned:plans.filter(c=>!sent(c))}
  const ready=films.filter(c=>pending(c)&&!c.fileIssue)
  const list=date?plans.filter(c=>dayKey(c.post!.when||c.post!.verified||c.post!.created)===date):
    sections[tab]||sections.ready
  if(tab!=='ready'||date)list.sort((a,b)=>(a.post?.when||a.post?.created||0)-(b.post?.when||b.post?.created||0))
  const selectedReady=ready.filter(c=>selected.includes(c.id))
  const tabs=[['ready','待发布'],['planned','发布中'],['sent','已发布'],['issues','需处理']]
  return <section className="page dy">
    <div className="section-bar">
      <div className="row"><h1>发布台</h1>{state.paused?<Chip>调度暂停</Chip>:!route(state)&&
        <button className="link" onClick={()=>open({kind:'node',id:'douyin'})}>发布未接通</button>}</div>
      <div className="row actions">
        <button className="btn" onClick={()=>void folder('out')}><FolderOpen size={16}/>待发布</button>
        <button className="btn" onClick={()=>open({kind:'rules'})}><Settings2 size={16}/>发布规则</button>
      </div>
    </div>
    <AccountBar/>
    <div className="dy-overview">
      <section className="dy-identity">
        <Account/>
        <button className="dy-rule" onClick={()=>open({kind:'rules'})}>
          <span><i className={'led '+(manual?'dim':'')}/>{manual?'逐片确认':'新片自动发布'}</span>
          <span>{modeNames[p.mode]}{p.mode!=='now'?' · '+p.slots.join(' / '):''}<ChevronRight size={15}/></span>
        </button>
      </section>
      <Calendar items={plans} date={date} choose={choose}/>
    </div>
    <LiveStatus/>
    <div className="dy-tools">
      <div className="segmented">{tabs.map(([id,text])=><button key={id} aria-label={text} aria-pressed={!date&&tab===id}
        onClick={()=>{filter(id);choose('');pick([])}}>{text}<span className="dy-count">{sections[id].length}</span>{id==='issues'&&films.some(issue)&&<i className="led bad"/>}</button>)}</div>
      {date?<button className="btn compact" onClick={()=>choose('')}>{date}<X size={14}/></button>:
        tab==='ready'&&ready.length>0?<div className="row">
          <button className="btn clear" onClick={()=>pick(selectedReady.length?[]:ready.slice(0,30).map(c=>c.id))}>
            {selectedReady.length?'取消选择':ready.length>30?'选前 30 部':'全选'}</button>
          <button className="btn primary" disabled={!selectedReady.length} onClick={()=>open({kind:'post',ids:selectedReady.map(c=>c.id)})}>
            <CalendarClock size={16}/>批量排期{selectedReady.length?' '+selectedReady.length:''}</button></div>:null}
    </div>
    {list.length?<div className="dy-list">{list.map(c=>{
      const q=c.post,ready=pending(c),marked=selected.includes(c.id)
      const view=()=>open(ready?{kind:'post',ids:[c.id]}:q&&q.status!=='cancelled'&&q.status!=='error'?
        {kind:'track',id:c.id}:{kind:'detail',id:c.id})
      return <article key={c.id} className={marked?'marked':''}>
        {tab==='ready'&&!date&&<IconButton label={'选择'+c.story.title} aria-pressed={marked} disabled={!!c.fileIssue}
          onClick={()=>{if(marked)pick(selected.filter(x=>x!==c.id));else if(selectedReady.length<30)pick([...selected,c.id]);else toast.error('每批最多 30 部')}}>
          {marked?<SquareCheck size={19}/>:<Square size={19}/>}</IconButton>}
        <button className="dy-movie" onClick={()=>open({kind:'detail',id:c.id})}>
          {!c.fileIssue?<img src={'./poster/'+c.id} alt="" loading="lazy"/>:<Film size={20}/>}
          <span><strong>{c.story.title}</strong><small>#{pad(c.number!)}　{c.seconds?duration(c.seconds):'1080p'}</small></span>
        </button>
        <div className="dy-summary"><strong>{q?.title||expand(p.title,c)}</strong>
          <small>{c.fileIssue||c.publishIssue||q?.error||q?.caption||expand(p.caption,c)}</small></div>
        <div className="dy-time">{q&&!ready?<><span>{timing(q)}</span><small>{q.evidence==='manual'?'人工核实':modeNames[q.mode]}</small></>:<small>{c.producer}</small>}</div>
        <Chip tone={issue(c)?'bad':''}>{heading(c)}</Chip>
        <button className={'btn compact'+(ready?' primary':'')} onClick={view} disabled={ready&&!!c.fileIssue&&!c.relocated}>
          {ready?<><Send size={14}/>发布</>:<>详情<ChevronRight size={14}/></>}</button>
      </article>
    })}</div>:<div className="empty stack dy-empty">
      <CalendarClock size={30}/>{date?'当天没有排期':tab==='ready'?'没有待发布的成片':tab==='sent'?'没有已发布的作品':tab==='issues'?'没有异常':'没有发布计划'}
      {tab==='ready'&&!date&&<button className="btn" onClick={()=>go('library')}><Film size={16}/>成片库</button>}
    </div>}
  </section>
}

export function FilmPublish({c}:{c:Card}){
  const {open}=useControl()
  const submit=pending(c)
  return <button className="btn compact dy-film" type="button" disabled={submit&&!!c.fileIssue}
    onClick={()=>open(submit?{kind:'post',ids:[c.id]}:{kind:'track',id:c.id})}>
    <DouyinMark size={15}/>{submit?'发抖音':heading(c)}</button>
}

function Disclosure({mode,when=0}:{mode:Mode;when?:number}){
  return <div className="dy-meta">
    <span>仅抖音 · 公开可见 · 声明 AI 生成</span>
    {mode==='local'?<small>本机定时需工厂在线，超过 10 分钟暂停投稿</small>:
      mode==='native'&&when>Date.now()+nativeWindow?<small>将在 {dateLabel(when-nativeWindow)} 起由本机向抖音提交排期</small>:
      mode==='native'?<small>抖音定时 · 2 小时后至 14 天内</small>:null}
  </div>
}

export function PublishRules(){
  const {state,apply,open,pending}=useControl()
  const p=state.publishing
  const [original]=useState(p)
  const [alias,setAlias]=useState(p.alias)
  const [initialReview]=useState(getNode(state,'douyin')!.review)
  const [auto,setAuto]=useState(!getNode(state,'douyin')!.review)
  const [mode,setMode]=useState(p.mode)
  const [slots,setSlots]=useState(p.slots)
  const [title,setTitle]=useState(p.title)
  const [caption,setCaption]=useState(p.caption)
  const [confirm,setConfirm]=useState('')
  const canSave=title.trim()&&caption.trim()&&(!auto||p.connected&&route(state))
  const sample=state.cards.find(c=>c.state==='ready')||state.cards.find(c=>c.state==='review')||state.cards[0]
  const remove=async()=>{
    const drop=confirm==='remove'
    if(await apply({action:drop?'dyRemove':'dyDisconnect',version:original.version,confirmed:true},
      drop?'已删除账号':'已断开抖音'))open(null)
  }
  async function save(){
    if(!canSave)return
    if(auto&&confirm!=='auto'){setConfirm('auto');return}
    const sameRules=original.alias===p.alias&&initialReview===getNode(state,'douyin')!.review&&original.mode===p.mode&&original.title===p.title&&
      original.caption===p.caption&&original.slots.join('|')===p.slots.join('|')
    if(await apply({action:'dySettings',version:sameRules?p.version:original.version,auto,account:p.account,mode,slots,
      alias:alias.trim(),title,caption,confirmed:confirm==='auto'},'已保存发布规则'))open(null)
  }
  return <PanelFrame title="发布规则" submit={()=>void save()} footer={
    confirm?<><button className="btn" type="button" onClick={()=>setConfirm('')}>返回</button>
      <button className={'btn '+(confirm==='auto'?'primary':'danger-text')} disabled={pending} type="button"
        onClick={()=>void (confirm==='auto'?save():remove())}>{confirm==='auto'?'确认新片自动发布':confirm==='remove'?'确认删除账号':'确认断开账号'}</button></>:
      <><button type="button" className="btn clear danger-text" disabled={!!state.jobs.douyin} onClick={()=>setConfirm('remove')}><Trash2 size={15}/>删除账号</button>
        {p.account&&p.connected&&<IconButton label="断开账号" disabled={!!state.jobs.douyin} onClick={()=>setConfirm('disconnect')}><Unlink size={16}/></IconButton>}
        <div className="grow"/><Submit disabled={!canSave}>保存规则</Submit></>}>
    {confirm?<div className="dy-confirm">
      <strong>{p.account?'@'+p.account:p.alias||'未连接的账号'}</strong>
      {confirm==='auto'?<>
        <h3>后续新片自动公开发布</h3>
        <p>{modeNames[mode]}{mode!=='now'?' · 每日 '+slots.join(' / ')+'（北京时间）':''}</p>
        <div className="dy-readout"><strong>{title}</strong><p>{caption}</p></div>
        <Disclosure mode={mode}/>
        <small>仅对新输出的制作成片生效，已有文件和历史副本除外。</small>
      </>:confirm==='remove'?<><h3>从发布台删除账号</h3><p>停用本机连接，保留成片和发布记录。重新扫码绑定同一抖音号可恢复记录。</p></>:<><h3>断开抖音连接</h3><p>停用新片自动发布。再次连接需重新登录。</p></>}
    </div>:<>
      <Account compact/>
      <LiveStatus/>
      <Field title="账号备注"><input aria-label="账号备注" value={alias} maxLength={24} onChange={e=>setAlias(e.target.value)}/></Field>
      <Toggle title="新片自动发布" value={auto} change={setAuto} disabled={!auto&&!p.connected}/>
      {!auto&&!getNode(state,'douyin')!.review&&<div className="warning">尚未提交的自动排期将取消。已提交的作品需在抖音管理。</div>}
      <Field title="发布方式"><ModePick mode={mode} change={setMode}/></Field>
      {mode!=='now'&&<Field title="每日时段" aux={<small>北京时间</small>}>
        <div className="dy-slots">
          {slots.map((s,i)=><div className="row" key={i}>
            <input type="time" aria-label={'时段'+(i+1)} value={s} required onChange={e=>setSlots(slots.map((v,j)=>j===i?e.target.value:v))}/>
            {slots.length>1&&<IconButton label={'移除时段'+(i+1)} onClick={()=>setSlots(slots.filter((_,j)=>j!==i))}><X size={14}/></IconButton>}
          </div>)}
          {slots.length<12&&<button type="button" className="btn" onClick={()=>setSlots([...slots,''])}><Plus size={15}/>时段</button>}
        </div>
      </Field>}
      <Field title="标题模板"><input required aria-label="标题模板" maxLength={30} value={title} onChange={e=>setTitle(e.target.value)}/></Field>
      <Field title="描述模板"><textarea required aria-label="描述模板" maxLength={1000} rows={3} value={caption}
        onChange={e=>setCaption(e.target.value)}/>
        <div className="row">{['{编号}','{标题}','{设定}'].map(t=>
          <button key={t} type="button" className="btn compact" onClick={()=>setCaption(c=>c+t)}>{t}</button>)}</div>
      </Field>
      {sample&&<div className="dy-readout"><strong>{expand(title,sample)}</strong><p>{expand(caption,sample)}</p></div>}
      <Disclosure mode={mode}/>
    </>}
  </PanelFrame>
}
type Draft={id:string;version:number;hash:string;title:string;caption:string;date:string}
function startDrafts(state:State,ids:string[],mode:Mode,fill=false){
  const p=state.publishing
  const used=new Set(state.cards.filter(c=>c.post&&!ids.includes(c.id)&&!pending(c)).map(c=>c.post!.when))
  return ids.map(id=>{
    const c=getCard(state,id)!
    const q=c.post
    const date=!fill&&q&&q.when>Date.now()?dateValue(q.when):slot(state,mode,used)
    return {id,version:c.version,hash:c.hash!,title:q?.title||expand(p.title,c),
      caption:q?.caption||expand(p.caption,c),date}
  })
}
export function PostPanel({ids}:{ids:string[]}){
  const {state,open,apply,go,pending:busy}=useControl()
  const p=state.publishing
  const [mode,change]=useState<Mode>(ids.length===1?getCard(state,ids[0])?.post?.mode||p.mode:p.mode)
  const [forms,set]=useState(()=>startDrafts(state,ids,mode))
  const [approval,confirm]=useState('')
  const [dirty,mark]=useState(false)
  const stale=forms.some(d=>{const c=getCard(state,d.id);return !c||!editable(c)||c.version!==d.version||c.hash!==d.hash})
  const edit=(i:number,data:Partial<Draft>)=>{mark(true);set(forms.map((d,k)=>i===k?{...d,...data}:d))}
  const reflow=(kind:Mode)=>{
    change(kind)
    if(kind==='now')return
    const fresh=startDrafts(state,ids,kind,true)
    set(forms.map((d,i)=>({...d,date:fresh[i].date})))
  }
  async function place(){
    if(!p.connected||!route(state)||stale)return
    const items=forms.map(({date,...v})=>({...v,mode,when:mode==='now'?0:toMs(date)}))
    if(items.some(v=>!v.title.trim()||v.title.length>30||!v.caption.trim()||v.caption.length>1000)){
      toast.error('请核对标题和描述的长度');return
    }
    if(mode!=='now'&&(items.some(v=>!(v.when>Date.now()))||new Set(items.map(v=>v.when)).size!==items.length)){
      toast.error('请选择互不重复的未来时间');return
    }
    if(mode==='native'&&items.some(v=>v.when<=Date.now()+120*MIN)){
      toast.error('抖音定时需提前 2 小时，可改用本机定时');return
    }
    if(approval!==p.account){confirm(p.account);return}
    if(await apply({action:'dyQueue',account:approval,items,confirmed:true},'已加入抖音发布队列')){
      go('publish','planned')
    }
  }
  const first=getCard(state,ids[0])!
  const disabled=stale||!route(state)||!p.connected||busy
  return <PanelFrame title={approval?'确认发布':ids.length>1?'批量排期':'发布到抖音'} wide={ids.length>1} css="dy-dialog"
    guard={()=>!dirty||window.confirm('放弃这次修改？')} submit={()=>{if(!approval)void place()}}
    footer={approval?<><button type="button" className="btn" onClick={()=>confirm('')}>返回修改</button>
      <button type="button" className="btn primary" disabled={disabled||approval!==p.account} onClick={()=>void place()}>
        <Send size={15}/>{mode==='now'?'确认立即发布':'确认定时发布'}{forms.length>1?' '+forms.length+' 部':''}</button></>:
      <>{ids.length===1&&first.post?.status==='queued'&&<button className="link danger-text" type="button"
        onClick={async()=>{if(await apply(command(first,'dyCancel'),'已取消排期'))open(null)}}>取消排期</button>}
        <div className="grow"/><button type="submit" className="btn primary" disabled={disabled}>核对发布<ChevronRight size={15}/></button></>}>
    {approval?<div className="dy-confirm"><strong>@{approval}</strong>
      <Disclosure mode={mode} when={Math.max(...forms.map(d=>toMs(d.date)||0))}/>
      {state.paused&&<div className="warning">调度已暂停，恢复后处理</div>}
      {getNode(state,'douyin')?.blocked&&<div className="warning">后续投稿已暂停，恢复后处理</div>}
      {forms.map((d)=><div key={d.id} className="dy-readout">
        <small>{getCard(state,d.id)!.filename}</small><strong>{d.title}</strong><p>{d.caption}</p>
        <span className="row"><Clock3 size={14}/>{modeNames[mode]}{mode!=='now'?' · '+d.date.replace('T',' ')+' 北京时间':''}</span>
      </div>)}
    </div>:<>
      <Account compact/>
      {!p.connected&&<LiveStatus/>}
      <ModePick mode={mode} change={reflow}/>
      {forms.length>1&&mode!=='now'&&<button type="button" className="btn" onClick={()=>reflow(mode)}>
        <CalendarClock size={15}/>按每日时段重排 · {p.slots.join(' / ')}</button>}
      {forms.map((d,i)=>{
        const c=getCard(state,d.id)!
        return <div key={d.id} className="dy-draft">
          <div className="dy-draft-film"><img src={'./poster/'+c.id} alt=""/><span><strong>{c.filename}</strong>
            <small>{c.seconds?duration(c.seconds)+' · ':''}1080 × 1920</small></span></div>
          <Field title="作品标题" aux={<small>{d.title.length} / 30</small>}>
            <input aria-label="作品标题" value={d.title} required maxLength={30} onChange={e=>edit(i,{title:e.target.value})}/></Field>
          <Field title="作品描述"><textarea aria-label="作品描述" rows={forms.length>1?2:4} required maxLength={1000} value={d.caption}
            onChange={e=>edit(i,{caption:e.target.value})}/></Field>
          {mode!=='now'&&<Field title="发布时间" aux={<small>北京时间</small>}><input required type="datetime-local"
            aria-label="发布时间" min={dateValue(Date.now()+(mode==='native'?121:1)*MIN)} value={d.date} onChange={e=>edit(i,{date:e.target.value})}/>
            {mode==='native'&&toMs(d.date)>Date.now()+nativeWindow&&
              <small>本机提交 · {dateLabel(toMs(d.date)-nativeWindow)}</small>}</Field>}
        </div>
      })}
      <Disclosure mode={mode} when={Math.max(...forms.map(d=>toMs(d.date)||0))}/>
    </>}
    {(stale||!route(state))&&<div className="warning">{stale?'成片状态已有变化，请重新打开':'待发布与抖音未接通'}</div>}
  </PanelFrame>
}

export function TrackPanel({id}:{id:string}){
  const {state,apply,open,pending}=useControl()
  const c=getCard(state,id)!
  const q=c.post!
  const job=state.jobs.douyin
  const [action,ask]=useState('')
  const checked=['scheduled','review','submitted','uncertain','rejected'].includes(q.status)
  const ok=state.publishing.account===q.account&&state.publishing.connected
  async function resolve(){
    const req=action==='release'?command(c,'dyRelease',{account:q.account,notPosted:true}):command(c,'receipt',{confirmed:true})
    if(await apply(req,'已更新发布状态'))open(null)
  }
  return <PanelFrame title="发布记录" extra={<Chip tone={issue(c)?'bad':''}>{heading(c)}</Chip>}
    footer={action?<><button type="button" className="btn" onClick={()=>ask('')}>返回</button>
      <button type="button" className="btn primary" disabled={pending||!!job||!checked} onClick={()=>void resolve()}>
        <Check size={15}/>{action==='release'?'确认未发布':'确认已发布'}</button></>:
      available(c)&&q.status==='queued'?<>
        <button type="button" className="btn danger-text" disabled={pending}
          onClick={async()=>{if(await apply(command(c,'dyCancel'),'已取消排期'))open(null)}}>取消排期</button>
        <div className="grow"/><button type="button" className="btn primary" onClick={()=>open({kind:'post',ids:[c.id]})}>
          <Pencil size={14}/>修改计划</button></>:checked&&available(c)?<>
        <button type="button" className="btn clear" disabled={!!job||pending} onClick={()=>ask('release')}>已取消或未发出</button>
        <div className="grow"/>
        <button type="button" className="btn" disabled={!!job||pending||q.when>Date.now()} onClick={()=>ask('published')}>
          <CircleCheck size={15}/>已发布</button>
        {q.status!=='rejected'&&<button type="button" className="btn primary" disabled={!!job||pending||!ok}
          onClick={()=>void apply(command(c,'dyLookup'))}><RotateCw size={15}/>核查状态</button>}</>:
        <button type="button" className="btn" onClick={()=>open({kind:'detail',id})}>查看成片<ChevronRight size={14}/></button>}>
    <div className="dy-draft-film">{!c.fileIssue&&<img src={'./poster/'+id} alt=""/>}<span><strong>{c.filename}</strong><small>{q.account?'@'+q.account:'本地回执'}</small></span></div>
    <div className="dy-readout"><strong>{q.title}</strong><p>{q.caption}</p></div>
    <div className="group dy-details">
      <div><small>投递方式</small><span>{q.evidence==='manual'?'人工核实':(q.automatic?'新片自动 · ':'')+modeNames[q.mode]}</span></div>
      {!!q.when&&<div><small>发布时间</small><span>{dateValue(q.when).replace('T',' ')} 北京时间</span></div>}
      {q.status==='queued'&&q.start>Date.now()&&<div><small>本机提交</small><span>{dateLabel(q.start)}</span></div>}
      {q.videoId&&<div><small>作品编号</small><span>{q.videoId}</span></div>}
      {!!q.checked&&<div><small>上次核实</small><span>{dateLabel(q.checked)}</span></div>}
      {!!q.nextCheck&&<div><small>下次核实</small><span>{dateLabel(q.nextCheck)}</span></div>}
      {q.evidence&&<div><small>回执</small><span>{q.evidence==='douyin'?'作品管理':'人工核实'}</span></div>}
    </div>
    {(q.error||c.fileIssue)&&<div className="warning">{c.fileIssue||q.error}</div>}
    {action?<div className="warning">{action==='release'?'我已在抖音核实作品未发布且没有生效的定时任务。此操作只解除本机锁定。':
      '我已核实作品发布成功，允许将原片归档。'}</div>:<>
      {checked&&available(c)&&<Account compact/>}
      {checked&&q.status==='scheduled'&&<small>已提交的定时作品可在抖音作品管理改期或取消。</small>}
      {job&&<LiveStatus/>}
    </>}
  </PanelFrame>
}
