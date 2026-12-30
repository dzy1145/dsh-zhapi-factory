import {useCallback, useEffect, useRef, useState} from 'react'
import {createRoot} from 'react-dom/client'
import {Archive, ArrowUpToLine, Box, Check, ChevronRight, CircleAlert, CircleCheck, Clapperboard, Film, FolderOpen,
  Heart, History, LayoutDashboard, ListVideo, LoaderCircle, Pause, Play, RotateCcw, Search, Settings2, SquareDashed} from 'lucide-react'
import {CalendarClock} from 'lucide-react'
import {Toaster, toast} from 'sonner'
import '@xyflow/react/dist/style.css'
import './style.css'
import {api, badge, Chip, Choice, Clock, command, Context, duration, folder,
  getNode, IconButton, inQueue, Like, pad, useControl} from './ui'
import type {Card, Cmd, Control, Meta, Panel, State, Tab} from './ui'
import {Flow,StationIcon} from './flow'
import {AddPanel, Compose, Events, NodePanel, Settings, WirePanel} from './controls'
import {Manual, Review, ScriptCard, StoryDetail} from './stories'
import {PublishDesk, PublishRules, PostPanel, TrackPanel, FilmPublish, AddAccount} from './publishing'

const tabs = [
  {id:'work',name:'工作台',Icon:LayoutDashboard},
  {id:'queue',name:'制作队列',Icon:ListVideo},
  {id:'library',name:'成片库',Icon:Clapperboard},
  {id:'publish',name:'发布台',Icon:CalendarClock},
  {id:'likes',name:'喜欢',Icon:Heart}
] as const
function Header({tab,online}:{tab:Tab;online:boolean}){
  const {state,open,go,apply,pending}=useControl()
  const count=state.cards.filter(inQueue).length
  const problems=Object.values(state.accounts).some(a=>!a.removed&&(a.blocked||a.error||state.cards.some(c=>
    c.fileIssue||c.publishIssues?.[a.id]||c.posts?.[a.id]?.error||c.posts?.[a.id]?.status==='uncertain')))
  return <header className="top">
    <div className="wrap top-inner">
      <button className="brand" onClick={()=>go('work')}><img src="./icon.svg" width={34} height={34} alt=""/>扎啤工厂</button>
      <nav>{tabs.map(({id,name,Icon})=>
        <button key={id} aria-current={tab===id?'page':undefined} onClick={()=>go(id)}>
          <Icon size={17} strokeWidth={1.9}/>{name}{id==='queue'&&count>0&&<Chip>{count}</Chip>}
          {id==='publish'&&problems&&<i className="led bad" title="抖音发布需处理" aria-hidden="true"/>}
        </button>)}</nav>
      <div className="row statusbar">
        <button className={'run-btn'+(!online?' offline':state.paused?' paused':'')} disabled={!online||pending}
          title={state.paused?'恢复调度':'暂停后续派单'} onClick={()=>void apply({action:'settings',paused:!state.paused},
            state.paused?'已恢复调度':'已暂停后续派单')}>
          <i className="led"/>{!online?'已断开':state.paused?'已暂停':'运行中'}
          {online&&(state.paused?<Play size={12} fill="currentColor"/>:<Pause size={12} fill="currentColor"/>)}
        </button>
        <div className="divider"/>
        <IconButton label="运行记录" onClick={()=>open({kind:'events'})}><History size={18}/></IconButton>
        <IconButton label="工厂设置" onClick={()=>open({kind:'settings'})}><Settings2 size={18}/></IconButton>
      </div>
    </div>
  </header>
}

function QueueRow({c}:{c:Card}){
  const {state,apply,open,pending,frames}=useControl()
  const job=Object.values(state.jobs).find(t=>t.card===c.id)
  const render=job&&frames[job.id]
  const [next,reroute]=useState('')
  const n=getNode(state,job?.node||c.failedNode||c.at)
  const after=state.edges.filter(e=>e.source===c.at&&e.enabled).map(e=>getNode(state,e.target)!).filter(x=>x?.enabled)
  const unavailable=(!after.length&&c.at!=='out')||(c.target&&!after.find(a=>a.id===c.target))||!getNode(state,c.at)?.enabled
  const waiting=c.state==='queued'
  const issue=c.state==='failed'
  const retryable=issue&&['producing','checking','editing'].includes(c.failedStep||'')
  const options=after.filter(a=>a.role===n?.role&&a.initialized)
  const selected=options.find(o=>o.id===(next||n?.id))?.id??options[0]?.id
  const detail=issue?c.error:waiting?(state.paused?'调度暂停':unavailable?'等待接通':'等待空闲节点'):job?.phase
  const from=state.nodes.filter(x=>x.role==='producer').findIndex(x=>x.id===n?.id)
  return <article className={'queue-item'+(issue?' trouble':'')}>
    <div className="queue-no">{c.number?'#'+pad(c.number):<SquareDashed size={16}/>}</div>
    <button className="queue-main" onClick={()=>open({kind:'detail',id:c.id})}>
      <strong>{c.story.title}</strong><span>{detail}{render?' · 高清 '+render.frames+' / '+render.total+' 帧':''}</span>
      {render&&<progress max={render.total} value={render.frames} aria-label="高清渲染进度"/>}
    </button>
    {retryable&&options.length?<Choice label={'重试会话'+c.story.title} value={selected||''} onChange={reroute} options={options.map(o=>[o.id,o.name])}/>:
      waiting&&c.at!=='out'?<Choice label={'分配'+c.story.title} value={c.target||''} options={[['','自动分配'],
      ...after.map(t=>[t.id,t.name] as [string,string])]} onChange={target=>void apply(command(c,'queue',{target}))}/>:
      n&&<button className="worker-link" onClick={()=>open({kind:'node',id:n.id})}><StationIcon n={n} index={from}/>{n.name}</button>}
    <div className="queue-tag">
      {job?<><LoaderCircle size={15} className="spin"/><Clock since={job.start}/></>:
        <Chip tone={issue?'bad':''}>{badge[c.state]}</Chip>}
    </div>
    <div className="row actions">
      {waiting?<><IconButton label="置顶" onClick={()=>void apply(command(c,'queue',{first:true}))}><ArrowUpToLine size={17}/></IconButton>
        {(!c.original||c.hash)&&<IconButton label="撤回审阅" onClick={()=>void apply(command(c,'restore'),'已撤回审阅')}><RotateCcw size={16}/></IconButton>}</>:
        issue?<>{['producing','checking'].includes(c.failedStep||'')&&<button className="btn compact" disabled={pending}
          onClick={()=>void apply(command(c,'verify'))}>重新验收</button>}
          <button className="btn compact" disabled={pending} onClick={()=>void apply(command(c,'retry',retryable?{target:selected}:{}))}>重试</button></>:
          <IconButton label="任务详情" onClick={()=>open({kind:'detail',id:c.id})}><ChevronRight size={17}/></IconButton>}
    </div>
  </article>
}
function Queue(){
  const {state,go,open}=useControl()
  const list=state.cards.filter(inQueue).sort((a,b)=>a.order-b.order)
  const doing=list.filter(c=>c.state!=='queued'&&c.state!=='failed')
  const pending=list.filter(c=>c.state==='queued')
  const failed=list.filter(c=>c.state==='failed')
  const workers=state.nodes.filter(n=>n.role==='producer')
  return <section className="page">
    <div className="section-bar"><h1>制作队列</h1>
      <button className="btn" onClick={()=>open({kind:'settings'})}>并行上限 {state.limit}<Settings2 size={15}/></button>
    </div>
    <div className="workers">{workers.map((n,index)=>{
      const job=state.jobs[n.id]
      return <button key={n.id} onClick={()=>open({kind:'node',id:n.id})}><StationIcon n={n} index={index}/>
        <span><strong>{n.name}</strong><small>{job?job.phase:!n.enabled?'已暂停':n.error?'需处理':'空闲'}</small></span>
        <i className={'led '+(!n.enabled?'dim':n.error?'bad':'')}/></button>
    })}</div>
    {([['需处理',failed],['进行中',doing],['排队中',pending]] as [string,Card[]][]).map(([title,items])=>items.length>0&&
      <section key={title} className="queue-group"><h3>{title} <Chip>{items.length}</Chip></h3>
        <div>{items.map(c=><QueueRow c={c} key={c.id}/>)}</div></section>)}
    {!list.length&&<div className="empty stack"><ListVideo size={32}/>队列为空<button className="btn" onClick={()=>go('work')}>审阅剧本</button></div>}
  </section>
}
function FilmCard({c}:{c:Card}){
  const {state,open,apply,pending}=useControl()
  const [confirm,change]=useState(false)
  const ready=['ready','receipt','published'].includes(c.state)
  return <article className="film-card">
    <button className="poster" onClick={()=>open({kind:'detail',id:c.id})} aria-label={'播放'+c.story.title}>
      {c.fileIssue?<span className="warning">{c.fileIssue}</span>:<img src={'./poster/'+c.id} loading="lazy" alt=""/>}
      <span className="playmark"><Play size={20} fill="white"/></span>
      <span className="movie-quality">{c.seconds?duration(c.seconds):'1080p'}</span>
    </button>
    <div className="film-label">
      <button className="movie-name" onClick={()=>open({kind:'detail',id:c.id})}>
        <strong>{c.number?pad(c.number)+' ':''}{c.story.title}</strong>
        <small>{c.producer} · {c.state==='published'?'已归档':badge[c.state]}</small>
      </button><Like c={c}/>
    </div>
    {ready&&<div className="film-actions">{c.state!=='receipt'&&!confirm&&<FilmPublish c={c}/>}
      {c.state!=='receipt'&&c.post&&!['error','cancelled'].includes(c.post.status)?null:confirm?<><button className="btn clear compact" onClick={()=>change(false)}>取消</button>
      <button className="btn compact primary" disabled={pending} onClick={async()=>{
        if(await apply(command(c,'receipt',{confirmed:true,confirmArchive:c.state==='receipt'}),'已记录发布状态'))change(false)
      }}><Check size={14}/>{c.state==='receipt'?'确认归档':(state.publishing.account?'@'+state.publishing.account+' ':'')+'确认已发布'}</button></>:
      <button className="btn compact" disabled={pending||(c.state==='receipt'&&c.confirmed)||!!c.fileIssue} onClick={()=>change(true)}><CircleCheck size={15}/>
        {c.state==='receipt'?(c.confirmed?'等待归档':'确认回执'):'标记已发布'}</button>}</div>}
  </article>
}
function Library({likes=false}:{likes?:boolean}){
  const {state}=useControl()
  const [q,search]=useState('')
  const [filter,select]=useState('all')
  const list=state.cards.filter(c=>likes?c.liked:['history','published','ready','receipt'].includes(c.state))
    .filter(c=>(filter==='all'||c.state===filter||(filter==='ready'&&c.state==='receipt'))&&
      (c.story.title+(c.producer||'')+(c.filename||'')).toLowerCase().includes(q.toLowerCase().trim()))
    .sort((a,b)=>likes?(b.likedAt||0)-(a.likedAt||0):(b.publishedAt||b.updated||b.created)-(a.publishedAt||a.updated||a.created))
  return <section className="page">
    <div className="section-bar">
      <h1>{likes?'喜欢':'成片库'}</h1>
      <div className="row actions">
        <label className="search"><Search size={16}/><input type="search" aria-label="搜索" placeholder="搜索故事" value={q} onChange={e=>search(e.target.value)}/></label>
        {!likes&&<>
          <button className="btn" onClick={()=>void folder('out')}><FolderOpen size={16}/>待发布</button>
          <button className="btn" onClick={()=>void folder('archive')}><Archive size={16}/>已发布</button>
        </>}
      </div>
    </div>
    {!likes&&<div className="segmented library-type">{[['all','全部'],['ready','待发布'],['published','已发布'],['history','过往作品']].map(([id,v])=>
      <button key={id} aria-pressed={id===filter} onClick={()=>select(id)}>{v}</button>)}</div>}
    {list.length?<div className={likes?'script-grid':'film-grid'}>
      {list.map(c=>likes?<ScriptCard key={c.id} c={c}/>:<FilmCard key={c.id} c={c}/>)}
    </div>:<div className="empty stack">{likes?<Heart size={29}/>:<Film size={29}/>}
      {q?'没有匹配的故事':likes?'还没有喜欢的剧本':'没有成片'}</div>}
  </section>
}
function CurrentPanel({p}:{p:Panel}){
  switch(p.kind){
    case 'account':return <AddAccount/>
    case 'post':return <PostPanel ids={p.ids}/>
    case 'rules':return <PublishRules/>
    case 'track':return <TrackPanel id={p.id}/>
    case 'batch':return <Compose id={p.id}/>
    case 'detail':return <StoryDetail id={p.id} edit={p.edit}/>
    case 'manual':return <Manual/>
    case 'wire':return <WirePanel source={p.source} target={p.target}/>
    case 'settings':return <Settings/>
    case 'events':return <Events/>
    case 'node':return <NodePanel id={p.id}/>
    case 'add':return <AddPanel/>
  }
}
function App(){
  const [state,setState]=useState<State>()
  const [meta,setMeta]=useState<Meta>()
  const [online,network]=useState(true)
  const [stopped,halt]=useState(false)
  const [tab,switchTo]=useState<Tab>(location.hash==='#publish'?'publish':'work')
  const [filter,setFilter]=useState('')
  const [publishVisit,refreshPublish]=useState(0)
  const [panel,open]=useState<Panel|null>(null)
  const [pending,setPending]=useState(false)
  const [frames,updateFrames]=useState<Control['frames']>({})
  const rendering=Object.values(state?.jobs??{}).filter(t=>t.kind==='producing').map(t=>t.id).join('.')
  useEffect(()=>{
    if(!rendering||stopped)return
    const cancel=new AbortController()
    const tick=async()=>{
      try{updateFrames(await api('render',undefined,cancel.signal))}catch{/* The next poll will retry. */}
    }
    void tick()
    const interval=setInterval(tick,6000)
    return()=>{cancel.abort();clearInterval(interval)}
  },[rendering,stopped])
  const latest=useRef(-1)
  useEffect(()=>{
    if(!panel||!['node','add','batch'].includes(panel.kind))return
    const ctrl=new AbortController()
    const reload=()=>{void api('meta',undefined,ctrl.signal).then(setMeta).catch(()=>{})}
    reload()
    const timer=setInterval(reload,4500)
    return()=>{ctrl.abort();clearInterval(timer)}
  },[panel])
  const lock=useRef(false)
  const account=useRef('')
  const sync=useCallback((s:State)=>{
    if(!s||s.rev<=latest.current)return
    if(account.current&&account.current!==s.accountId){
      open(p=>p&&['rules','account','post','track','detail'].includes(p.kind)?null:p)
      setFilter(old=>['ready','planned','sent','issues'].includes(old)?'':old)
    }
    account.current=s.accountId
    latest.current=s.rev;setState(s)
  },[])
  useEffect(()=>{
    if(stopped)return
    const ctrl=new AbortController()
    function stop(){halt(true)}
    window.addEventListener('factory:stopped',stop)
    async function watch(){
      let setup=false
      while(!ctrl.signal.aborted){
        try{
          if(!setup){setMeta(await api('meta',undefined,ctrl.signal));setup=true}
          sync(await api('state?after='+latest.current,undefined,ctrl.signal))
          network(true)
        }catch(e){
          if(ctrl.signal.aborted)return
          network(false)
          if((e as Error).message.includes('重新打开')){location.reload();return}
          await new Promise(r=>setTimeout(r,2200))
        }
      }
    }
    void watch()
    return()=>{ctrl.abort();window.removeEventListener('factory:stopped',stop)}
  },[sync,stopped])
  const apply=useCallback(async(req:Cmd,message?:string)=>{
    if(lock.current)return false
    lock.current=true;setPending(true)
    try{
      const s=await api('action',{accountId:state?.accountId,...req})
      sync(s);if(message)toast.success(message)
      return true
    }catch(e){toast.error((e as Error).message);return false}
    finally{lock.current=false;setPending(false)}
  },[sync,state?.accountId])
  if(stopped)return <div className="splash"><Box size={25}/>扎啤工厂已停止</div>
  if(!state||!meta)return <div className="splash">{online?<LoaderCircle size={22} className="spin"/>:<CircleAlert size={22}/>}{online?'扎啤工厂':'本地服务未连接'}</div>
  const go:Control['go']=(next,sub='')=>{
    history.replaceState(null,'',next==='publish'?'#publish':location.pathname)
    if(next==='publish')refreshPublish(v=>v+1)
    switchTo(next);setFilter(sub);open(null);window.scrollTo(0,0)
  }
  return <Context.Provider value={{state,meta,open,go,apply,pending,panel,frames}}>
    <Header tab={tab} online={online}/>
    <main className="wrap">
      {tab==='work'?<><Flow/><Review filter={filter} setFilter={setFilter}/></>:
        tab==='queue'?<Queue/>:tab==='publish'?<PublishDesk key={publishVisit+'-'+state.accountId} start={filter}/>:<Library key={tab+state.accountId} likes={tab==='likes'}/>}
    </main>
    {panel&&<CurrentPanel p={panel} key={JSON.stringify(panel)}/>}
    <Toaster richColors={false} position="bottom-center" duration={2300} toastOptions={{className:'feedback'}}/>
  </Context.Provider>
}
window.addEventListener('keydown',()=>document.body.dataset.key='true',true)
window.addEventListener('pointerdown',()=>document.body.dataset.key='false',true)
createRoot(document.getElementById('root')!).render(<App/>)
