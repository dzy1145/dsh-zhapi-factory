import {useLayoutEffect, useRef, useState} from 'react'
import type {ReactNode} from 'react'
import {ArrowRight, Check, CircleCheck, Copy, FilePlus2, Film, FolderOpen,
  History, ListChecks, NotebookPen, Pencil, RotateCcw, Sparkles} from 'lucide-react'
import {toast} from 'sonner'
import {Art} from './art'
import {FilmPublish} from './publishing'
import type {Card, Story} from './ui'
import {badge, Chip, Choice, Clock, command, count, duration, Empty, Field, folder, formatDate,
  getCard, getNode, IconButton, inReview, Like, pad, PanelFrame, Submit, useControl} from './ui'

const blank=():Story=>({title:'',narration:'',rule:'',scenes:['','','']})
function plain(s:Story){
  return ['【故事标题】《'+s.title+'》','【小镇规则】'+s.rule,'【完整旁白】\n'+s.narration,
    '【视觉名场面】\n'+s.scenes.map((x,i)=>(i+1)+'. '+x).join('\n')].join('\n\n')
}
function parseScript(value:string):Story{
  const parts=value.replace(/[\\*]/g,'').split(/【(?:故事标题|小镇规则|完整旁白|视觉名场面)】/g)
  if(parts.length!==5)throw Error('缺少标题、小镇规则、完整旁白或视觉名场面')
  const scenes=parts[4].trim().split(/(?:^|\n)\s*(?:[123][、.．)]|[-•])\s*/g).map(s=>s.trim()).filter(Boolean)
  if(scenes.length!==3)throw Error('视觉名场面需按 1、2、3 分行')
  return {title:parts[1].trim().replace(/[《》]/g,''),rule:parts[2].trim(),narration:parts[3].trim(),scenes}
}
function FormFields({s,set}:{s:Story;set:(story:Story)=>void}){
  return <>
    <Field title="故事标题"><input value={s.title} aria-label="故事标题" maxLength={42} required onChange={e=>set({...s,title:e.target.value})}/></Field>
    <Field title="小镇规则"><textarea aria-label="小镇规则" required value={s.rule} rows={3} onChange={e=>set({...s,rule:e.target.value})}/></Field>
    <Field title="完整旁白" aux={<small>{count(s.narration)} 字</small>}>
      <textarea className="narration" aria-label="完整旁白" required minLength={30} maxLength={5000}
        value={s.narration} rows={14} onChange={e=>set({...s,narration:e.target.value})}/>
    </Field>
    <Field title="视觉名场面">
      {s.scenes.map((value,i)=><textarea key={i} aria-label={'名场面 '+(i+1)} required
        rows={3} value={value} onChange={e=>set({...s,scenes:s.scenes.map((x,j)=>i===j?e.target.value:x)})}/>)}
    </Field>
  </>
}
export function Manual(){
  const {state,open,apply}=useControl()
  const [mode,change]=useState('paste')
  const [s,set]=useState(blank)
  const [text,write]=useState('')
  const [id,setId]=useState('desk')
  const options=state.nodes.filter(n=>['desk','writer'].includes(n.role)).map(n=>[n.id,n.name] as [string,string])
  async function add(){
    try{
      const story=mode==='paste'?parseScript(text):s
      if(await apply({action:'import',id,story},'已加入审阅台'))open(null)
    }catch(e){toast.error((e as Error).message)}
  }
  return <PanelFrame title="导入剧本" submit={add} footer={<Submit>加入待审</Submit>}>
    <div className="row spread">
      <div className="segmented">
        <button type="button" aria-pressed={mode==='paste'} onClick={()=>change('paste')}>原文</button>
        <button type="button" aria-pressed={mode==='form'} onClick={()=>{
          if(text&&mode==='paste'){try{set(parseScript(text))}catch(e){toast.error((e as Error).message);return}}
          change('form')}}>分栏</button>
      </div>
      <Choice label="接收节点" options={options} value={id} onChange={setId}/>
    </div>
    {mode==='form'?<FormFields s={s} set={set}/>:<textarea className="narration" rows={20} aria-label="剧本原文" required
      value={text} onChange={e=>write(e.target.value)}
      placeholder={'【故事标题】\n\n【小镇规则】\n\n【完整旁白】\n\n【视觉名场面】\n1.\n2.\n3.'}/>}
  </PanelFrame>
}

export function ScriptCard({c,select,toggle}:{c:Card;select?:boolean;toggle?:()=>void}){
  const {open,apply,pending}=useControl()
  const s=c.story
  const len=count(s.narration)
  const text=s.rule.replace(/^在扎啤小镇[，,。 ]*/,'')
  const film=Boolean(c.hash)
  const active=inReview(c)
  return <article data-card={c.id} className={'script-card'+(select?' chosen':'')}>
    <button className="card-main" aria-label={toggle?'选择'+s.title:'审阅'+s.title} aria-pressed={toggle?select:undefined}
      onClick={()=>toggle?toggle():open({kind:'detail',id:c.id})}>
      <div className="card-heading">
        <Art story={s}/>
        <div className="card-title">
          <h3>{s.title}</h3>
          <span className="card-meta">{film?<><Film size={14}/>1080p · {duration(c.seconds||0)}</>:
            <>{len} 字<i/>约 {duration(len/5.45)}</>}</span>
        </div>
      </div>
      <p className="synopsis">{text||s.narration}</p>
    </button>
    <div className="card-bottom">
      {toggle?<button className="text-btn" onClick={toggle}><span className={'selection '+(select?'checked':'')}>{select&&<Check size={12}/>}</span>{select?'已选':'选择'}</button>:
        <>
          <div className="row"><Like c={c}/>
            {active&&!film&&<IconButton label="编辑剧本" onClick={()=>open({kind:'detail',id:c.id,edit:true})}><Pencil size={16}/></IconButton>}
            {film&&active&&<Chip>成片待审</Chip>}
          </div>
          <div className="row actions">
            {active?<><button className="btn clear compact" disabled={pending} onClick={()=>void apply(command(c,'reject'),'已退回')}>退回</button>
              <button className="btn approve compact" disabled={pending} onClick={()=>void apply(command(c,'approve'),film?'成片已通过':'已批准，进入队列')}><Check size={15}/>批准</button></>:
              c.state==='rejected'?<button className="btn compact" onClick={()=>void apply(command(c,'restore'),'已恢复审阅')}><RotateCcw size={14}/>恢复</button>:
              <button className="text-btn" onClick={()=>open({kind:'detail',id:c.id})}>{badge[c.state]}<ArrowRight size={14}/></button>}
          </div>
        </>}
    </div>
  </article>
}

function useReflow(list:Card[]){
  const root=useRef<HTMLDivElement>(null)
  const old=useRef(new Map<string,{x:number;y:number}>())
  const width=useRef(0)
  const signature=list.map(c=>c.id).join('-')
  useLayoutEffect(()=>{
    const grid=root.current
    if(!grid)return
    const before=old.current
    const next=new Map<string,{x:number;y:number}>()
    const animate=before.size>0&&width.current===grid.clientWidth&&document.body.dataset.key!=='true'
    const reduce=matchMedia('(prefers-reduced-motion: reduce)').matches
    const bounds=grid.getBoundingClientRect()
    for(const child of grid.querySelectorAll<HTMLElement>('[data-card]')){
      const id=child.dataset.card!
      const previous=before.get(id)
      child.getAnimations().forEach(a=>a.cancel())
      const pos=child.getBoundingClientRect()
      const x=pos.left-bounds.left, y=pos.top-bounds.top
      next.set(id,{x,y})
      if(!animate||pos.top>innerHeight+150||pos.bottom<0)continue
      if(!previous){
        child.animate(reduce?[{opacity:0},{opacity:1}]:[{opacity:0,transform:'translateY(6px)'},{opacity:1,transform:'none'}],
          {duration:200,easing:'cubic-bezier(.23,1,.32,1)'})
      }else if(!reduce&&(x!==previous.x||y!==previous.y)){
        child.animate([{transform:'translate('+(previous.x-x)+'px,'+(previous.y-y)+'px)'},{transform:'none'}],
          {duration:250,easing:'cubic-bezier(.23,1,.32,1)'})
      }
    }
    old.current=next; width.current=grid.clientWidth
  },[signature])
  return root
}
export function Review({filter,setFilter}:{filter:string;setFilter:(s:string)=>void}){
  const {state,open,apply,pending}=useControl()
  const rejected=filter==='rejected'
  const [chosen,setChosen]=useState<string[]|null>(null)
  const list=state.cards.filter(c=>rejected?c.state==='rejected':inReview(c))
  const grid=useReflow(list)
  const selected=list.filter(c=>chosen?.includes(c.id))
  const all=list.length>0&&list.length===selected.length
  const writing=Object.values(state.jobs).filter(t=>t.kind==='writing')
  async function batch(what:string){
    const items=selected.map(c=>({id:c.id,version:c.version}))
    if(await apply({action:'bulk',items,what},'已处理 '+items.length+' 篇'))setChosen(null)
  }
  const choose=(cid:string)=>{setChosen(q=>q?.includes(cid)?q.filter(x=>x!==cid):[...(q||[]),cid])}
  const issues=state.nodes.filter(n=>n.error&&!state.jobs[n.id])
  return <section className="review">
    <div className="section-bar">
      <div className="row section-title">
        <button className={!rejected?'current':''} onClick={()=>{setFilter('');setChosen(null)}}>待审阅<Chip>{state.cards.filter(inReview).length}</Chip></button>
        <button className={rejected?'current':''} onClick={()=>{setFilter('rejected');setChosen(null)}}>已退回</button>
      </div>
      <div className="row actions">
        {chosen?<><button className="btn clear" onClick={()=>setChosen(null)}>取消</button>
          <button className="btn" onClick={()=>setChosen(all?[]:list.map(c=>c.id))}>{all?'全不选':'全选'}</button>
          {!rejected&&<button className="btn" disabled={!selected.length||pending} onClick={()=>void batch('reject')}>退回</button>}
          <button className="btn primary" disabled={!selected.length||pending} onClick={()=>void batch(rejected?'restore':'approve')}>
            <Check size={16}/>{rejected?'恢复':'批准'}{selected.length?' '+selected.length:''}</button></>:
          <>
            {list.length>0&&<button className="btn clear" onClick={()=>setChosen([])}><ListChecks size={17}/>多选</button>}
            <IconButton label="导入剧本" className="outlined" onClick={()=>open({kind:'manual'})}><FilePlus2 size={17}/></IconButton>
            <button className="btn primary" onClick={()=>open({kind:'batch'})}><Sparkles size={16}/>批量创作</button>
          </>}
      </div>
    </div>
    {issues.map(n=><button key={n.id} className="warning" onClick={()=>open({kind:'node',id:n.id})}>{n.name} · {n.error}<ArrowRight size={16}/></button>)}
    {writing.map(j=><button key={j.id} className="live-writing" onClick={()=>open({kind:'node',id:j.node})}>
      <Sparkles size={16}/>{getNode(state,j.node)?.name} · {j.phase} {j.count} 篇<Clock since={j.start}/></button>)}
    <div ref={grid} className="script-grid">{list.map(c=><ScriptCard key={c.id} c={c} select={chosen?.includes(c.id)}
      toggle={chosen?()=>choose(c.id):undefined}/>)}</div>
    {!list.length&&!writing.length&&<Empty text={rejected?'没有退回的剧本':'没有待审剧本'}/>}
  </section>
}

function ReadStory({s}:{s:Story}){
  return <div className="story-body">
    {s.rule&&<section><h4>小镇规则</h4><p className="rule">{s.rule}</p></section>}
    {s.narration&&<section><h4>完整旁白</h4>
      {s.narration.split(/\n+/).filter(Boolean).map((line,i)=><p key={i}>{line}</p>)}</section>}
    {s.scenes.length>0&&<section><h4>视觉名场面</h4>
      {s.scenes.map((line,i)=><div className="scene" key={i}><em>{'0'+(i+1)}</em><p>{line}</p></div>)}</section>}
  </div>
}
export function StoryDetail({id,edit=false}:{id:string;edit?:boolean}){
  const {state,open,apply,pending}=useControl()
  const c=getCard(state,id)!
  const [draft,set]=useState(c.story)
  const [version]=useState(c.version)
  const [mode,change]=useState(edit?'edit':'read')
  const [note,write]=useState('')
  const [old,pick]=useState(-1)
  const [target,pin]=useState('')
  const editors=state.nodes.filter(n=>['writer','editor'].includes(n.role)&&n.enabled&&n.initialized)
  const [editor,select]=useState(editors[0]?.id||'')
  const available=state.edges.filter(e=>e.source===c.at&&e.enabled).map(e=>getNode(state,e.target)!).filter(n=>n?.enabled)
  const review=inReview(c), editable=c.state==='review'
  const movie=c.hash||c.state==='history'
  const duplicate=c.state==='history'&&state.cards.find(x=>x.original===c.id)
  const s=old===-1?c.story:c.versions![old]
  function discard(){
    return mode!=='edit'||JSON.stringify(c.story)===JSON.stringify(draft)||window.confirm('放弃未保存的修改？')
  }
  async function act(action:string,extra:Record<string,unknown>={},message=''){
    if(await apply(command(c,action,extra),message))open(null)
  }
  async function save(){
    if(mode==='edit')await act('edit',{story:draft,version},'剧本已保存')
    if(mode==='rewrite'&&await apply({action:'rewrite',id:editor,card:c.id,version:c.version,note},'已发起改稿'))open(null)
  }
  const back=<button className="btn" type="button" onClick={()=>{if(discard()){set(c.story);change('read')}}}>取消</button>
  let footer:ReactNode
  if(mode==='edit')footer=<>{back}<Submit>保存修改</Submit></>
  else if(mode==='rewrite')footer=<>{back}<Submit disabled={!editor||!!state.jobs[editor]}>交给会话改稿</Submit></>
  else if(review&&old===-1)footer=<><button type="button" className="btn clear" disabled={pending} onClick={()=>void act('reject',{},'已退回')}>退回</button>
    <div className="grow"/>
    {available.length>1&&<Choice label="下发至" options={[[ '', '自动分配' ],...available.map(n=>[n.id,n.name] as [string,string])]} value={target} onChange={pin}/>}
    <button type="button" className="btn primary" disabled={pending} onClick={()=>void act('approve',{target},movie?'成片已通过':'已批准，进入队列')}><Check size={16}/>批准{movie?'成片':'剧本'}</button></>
  else if(c.state==='rejected')footer=<button type="button" className="btn primary" onClick={()=>void act('restore',{},'已恢复审阅')}><RotateCcw size={16}/>恢复</button>
  else if(c.state==='history')footer=duplicate?<button type="button" className="btn" onClick={()=>open({kind:'detail',id:duplicate.id})}>
    #{pad(duplicate.number!)} · {badge[duplicate.state]}<ArrowRight size={14}/></button>:mode==='duplicate'?<>
    {back}<button type="button" className="btn primary" disabled={pending} onClick={()=>void act('copyOriginal',{},'已加入输出队列')}>确认输出副本</button></>:
    <button type="button" className="btn" onClick={()=>change('duplicate')}><FolderOpen size={16}/>输出副本</button>
  else if(old>=0)footer=<><button className="btn" type="button" onClick={()=>pick(-1)}>返回当前稿</button>
    {editable&&<button className="btn primary" type="button" onClick={()=>void act('edit',{story:s},'已恢复此稿')}>恢复此稿</button>}</>
  else if(['ready','receipt','published'].includes(c.state))footer=<>
    {c.state!=='receipt'&&<FilmPublish c={c}/>}
    {(c.state==='receipt'||!c.post||['error','cancelled'].includes(c.post.status))&&
      <button type="button" className="btn" disabled={!!c.fileIssue||c.state==='receipt'&&c.confirmed} onClick={()=>change('publish')}><CircleCheck size={16}/>{c.state==='receipt'?'确认回执':'标记已发布'}</button>}
  </>
  if(mode==='publish')footer=<>{back}<button type="button" className="btn primary" onClick={()=>void act('receipt',{confirmed:true,confirmArchive:c.state==='receipt'},'已记录发布状态')}>{c.state==='receipt'?'确认归档':(state.publishing.account?'@'+state.publishing.account+' ':'')+'确认已发布'}</button></>
  return <PanelFrame title={mode==='edit'?'编辑剧本':c.story.title} wide submit={save} guard={discard} footer={footer}
    extra={<><Like c={c}/>{c.story.narration&&<IconButton label="复制剧本" onClick={()=>void navigator.clipboard.writeText(plain(s)).then(()=>toast.success('已复制'))}><Copy size={16}/></IconButton>}</>}>
    {mode==='edit'?<FormFields s={draft} set={set}/>:mode==='publish'?<div className="confirm-box"><ArchiveNotice c={c}/></div>:
    mode==='duplicate'?<div className="confirm-box"><FolderOpen size={34}/><strong>待发布 / {pad(state.nextNumber)} {c.story.title}.mp4</strong><p>保留原片</p></div>:<>
      <div className="row story-facts">
        {c.number&&<b>#{pad(c.number)}</b>}<Chip>{badge[c.state]}</Chip>
        <span>{count(s.narration)} 字</span><span>{c.producer||getNode(state,c.source)?.name}</span><div className="grow"/>
        {editable&&mode==='read'&&<><button type="button" className="btn compact" onClick={()=>{set(s);change('edit')}}><Pencil size={14}/>编辑</button>
          {editors.length>0&&<button type="button" className="btn compact" onClick={()=>change('rewrite')}><NotebookPen size={14}/>改稿</button>}</>}
      </div>
      {c.error&&<div className="warning">{c.error}</div>}
      {mode==='rewrite'&&<div className="inset">
        <Field title="改稿会话"><Choice label="改稿会话" value={editor} onChange={select}
          options={editors.map(n=>[n.id,n.name+(state.jobs[n.id]?' · 忙碌':'')])}/></Field>
        <Field title="修改意见"><textarea value={note} aria-label="修改意见" rows={4} onChange={e=>write(e.target.value)}/></Field>
      </div>}
      {c.fileIssue&&<div className="warning">{c.fileIssue}</div>}
      {movie&&!c.fileIssue&&<div className="movie-block">
        <video controls playsInline preload="metadata" src={'./movie/'+c.id} poster={'./poster/'+c.id}/>
        <div className="movie-trace"><h4>成片</h4>
          <strong>{c.filename||c.story.title}</strong><p>1080 × 1920 · 24 fps</p>
          {c.seconds&&<p>{duration(c.seconds)}</p>}
          <p>{((c.size||0)/1048576).toFixed(1)} MB</p>
          <button type="button" className="btn compact" onClick={()=>void folder('movie',c.id)}><FolderOpen size={15}/>所在目录</button>
          {c.backup&&<small>工程归档<br/>{c.backup}</small>}
          {!!c.preserved?.length&&<small>另存工件 {c.preserved.join('、')}</small>}
        </div>
      </div>}
      {!!c.versions?.length&&<div className="row version-picker"><History size={15}/>
        <Choice label="稿件版本" value={String(old)} onChange={v=>pick(Number(v))}
          options={[['-1','当前稿'],...c.versions.map((_,i)=>[String(i),'第 '+(c.versions!.length-i)+' 稿'] as [string,string])]}/></div>}
      <ReadStory s={s}/>
      <small className="date-line">{formatDate(c.created)}</small>
    </>}
  </PanelFrame>
}
function ArchiveNotice({c}:{c:Card}){
  const {state,meta}=useControl()
  const available=state.edges.some(e=>e.source==='out'&&e.enabled)&&getNode(state,'out')?.enabled&&getNode(state,'archive')?.enabled&&!state.paused
  return <><FolderOpen size={34}/><strong>{c.filename}</strong>
    <p>{available?'将转移到 '+meta.folders.archive:'已发布节点未接通或调度暂停，恢复后转移。'}</p></>
}
