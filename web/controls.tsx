import {useState} from 'react'
import {ArrowRight, ChevronRight, CircleDot, FolderOpen, Heart, Link2, LoaderCircle, Pause,
  Play, Plus, RotateCcw, Sparkles, Trash2, Unlink} from 'lucide-react'
import {toast} from 'sonner'
import type {Provider, Role, Station, Wire} from './ui'
import {Chip, Choice, Clock, CopyText, Empty, Field, folder, formatDate, getNode, IconButton,
  PanelFrame, Submit, Toggle, useControl} from './ui'
import {StationIcon} from './flow'
import {PublishNode} from './publishing'

type Option=[string,string]
function NumberInput({value,set,min,max,label}:{value:number;set:(v:number)=>void;min:number;max:number;label:string}){
  return <input aria-label={label} type="number" min={min} max={max} required value={value||''} onChange={e=>set(Number(e.target.value))}/>
}
function ModelSelector({provider,model,update}:{provider:Provider;model:string;update:(a:Partial<Station>)=>void}){
  const {meta}=useControl()
  const models=meta.providers[provider]
  const options:Option[]=models.map(m=>[m,m==='自动'?'自动 · '+(meta.automatic||'未连接'):m])
  if(!models.includes(model))options.push([model,model+' · 未连接'])
  return <Field title="DSH 模型"><Choice label="DSH 模型" value={model} options={options}
      onChange={model=>update({model})}/></Field>
}
function StudioControls({n,update}:{n:Partial<Station>;update:(a:Partial<Station>)=>void}){
  return <>
    <div className="fields-row">
      <Field title="分镜"><Choice label="分镜" value={n.director||'DSH 分镜'} options={[['DSH 分镜','DSH 分镜'],['本地分镜','本地分镜']]} onChange={director=>update({director})}/></Field>
      <Field title="渲染"><Choice label="渲染" value={n.quality||'标准'} options={[['标准','标准'],['精细','精细']]} onChange={quality=>update({quality})}/></Field>
    </div>
    <Field title="旁白"><Choice label="旁白" value={n.voice||'系统中文语音'} options={[['系统中文语音','系统中文语音 · 本机'],['云希','云希 · 微软在线'],['晓晓','晓晓 · 微软在线'],['云扬','云扬 · 微软在线']]} onChange={voice=>update({voice})}/></Field>
  </>
}
export function Compose({id}:{id?:string}){
  const {state,meta,apply,open}=useControl()
  const writers=state.nodes.filter(x=>x.role==='writer')
  const [picked,setId]=useState(id||writers.find(n=>!state.jobs[n.id]&&n.enabled)?.id||writers[0]?.id)
  const selected=writers.find(n=>n.id===picked)
  const [amt,change]=useState(selected?.count||5)
  const [topic,setTopic]=useState('')
  const busy=state.jobs[picked]
  const available=(n:Station)=>n.model==='自动'?meta.automatic:meta.providers.dsh.includes(n.model||'')?n.model:''
  const offline=!!selected&&!available(selected)
  async function submit(){
    if(await apply({action:'generate',id:picked,count:amt,topic},'已开始创作'))open(null)
  }
  return <PanelFrame small title="批量创作" submit={submit}
    footer={selected?<><span className="muted">{busy?'会话忙碌':offline?'DSH 模型未连接':selected.enabled?selected.min+'–'+selected.max+' 字 / 篇':'已暂停'}</span><div className="grow"/>
      <button className="btn primary" type="submit" disabled={offline||!selected.enabled||!!busy||!selected.initialized}><Sparkles size={16}/>创作 {amt||''} 篇</button></>:
      <button type="button" className="btn primary" onClick={()=>open({kind:'add'})}><Plus size={16}/>添加节点</button>}>
    {selected?<><Field title="编剧会话" aux={<button type="button" className="link" onClick={()=>open({kind:'node',id:picked})}>参数</button>}>
      <Choice label="编剧会话" value={picked} options={writers.map(n=>[n.id,n.name+' · '+(available(n)||'未连接')])}
        onChange={id=>{setId(id);change(getNode(state,id)?.count||5)}}/></Field>
      <Field title="篇数">
        <div className="count-pick">{[1,3,5,8,10].map(num=><button key={num} type="button" aria-pressed={amt===num}
          onClick={()=>change(num)}>{num}</button>)}<NumberInput value={amt} set={change} label="自定篇数" min={1} max={10}/></div>
      </Field>
      <Field title="创作方向" aux={<small>选填</small>}><textarea rows={4} aria-label="创作方向" maxLength={1600}
        value={topic} onChange={e=>setTopic(e.target.value)}/></Field>
      {selected.learn&&<Chip><Heart size={12}/> 按喜欢迭代</Chip>}</>:<Empty text="没有编剧会话"/>}
  </PanelFrame>
}
function namesFor(n:Station,all:Station[]){
  return all.filter(x=>x.role===n.role).findIndex(x=>x.id===n.id)
}
export function WirePanel({source,target}:{source:string;target:string}){
  const {state,open,apply}=useControl()
  const e=state.edges.find(l=>l.source===source&&l.target===target)
  if(!e)return null
  async function send(action:string){
    if(await apply({action,graphRev:state.graphRev,source,target}))open(null)
  }
  return <PanelFrame title="节点连接" small footer={<>
    <button type="button" className="btn danger-text" onClick={()=>void send('cut')}><Unlink size={15}/>断开</button>
    <div className="grow"/><button type="button" className="btn primary" onClick={()=>void send('toggleEdge')}>
      {e.enabled?<><Pause size={15}/>暂停连接</>:<><Play size={15}/>恢复连接</>}</button></>}>
    <div className="wire-pair">{[source,target].map((id,i)=>{
      const n=getNode(state,id)!
      return <div key={id}><StationIcon n={n} index={namesFor(n,state.nodes)}/><strong>{n.name}</strong>{!i&&<ArrowRight size={18}/>}</div>
    })}</div>
  </PanelFrame>
}

function Connections({n}:{n:Station}){
  const {state,apply,meta}=useControl()
  async function modify(action:string,e:Pick<Wire,'source'|'target'>){
    await apply({action,graphRev:state.graphRev,...e})
  }
  return <>{(['input','output'] as const).map(side=>{
    const input=side==='input'
    if(input?n.role==='writer':n.role==='archive')return null
    const possible=state.nodes.filter(m=>m.id!==n.id&&(input?meta.successors[m.role].includes(n.role):meta.successors[n.role].includes(m.role)))
    return <div key={side} className="group"><h4>{input?'上游':'下游'}</h4>
      {possible.map(m=>{
        const link=input?{source:m.id,target:n.id}:{source:n.id,target:m.id}
        const edge=state.edges.find(e=>e.source===link.source&&e.target===link.target)
        return <div className="connection" key={m.id}>
          <StationIcon n={m} index={namesFor(m,state.nodes)}/><span>{m.name}</span>
          <div className="grow"/>
          {edge?<><button type="button" className={'btn compact '+(edge.enabled?'approve':'')}
            onClick={()=>void modify('toggleEdge',edge)}>{edge.enabled?<><Link2 size={14}/>已接通</>:<><Pause size={14}/>已暂停</>}</button>
            <IconButton label={'断开'+m.name} onClick={()=>void modify('cut',edge)}><Unlink size={15}/></IconButton></>:
            <button type="button" className="btn compact" onClick={()=>void modify('connect',link)}><Plus size={14}/>连接</button>}
        </div>
      })}
    </div>
  })}</>
}
function Examples({n,update}:{n:Station;update:(a:Partial<Station>)=>void}){
  const {state}=useControl()
  const likes=state.cards.filter(c=>c.liked).sort((a,b)=>(b.likedAt||0)-(a.likedAt||0))
  const selected=n.examples||[]
  const mode=selected.length>0
  return <>
    <Toggle title="按喜欢迭代提示词" value={!!n.learn} change={learn=>update({learn})}/>
    {n.learn&&<>
      <Field title="参考剧本" aux={<small>{mode?'已选 '+selected.length+' / 12':'最近喜欢的 12 篇'}</small>}>
        <div className="samples">
          {likes.length===0?<Empty text="还没有喜欢的剧本"/>:
            <><button type="button" aria-pressed={!mode} onClick={()=>update({examples:[]})}>自动选取</button>
            {likes.map(c=><button type="button" key={c.id} aria-pressed={selected.includes(c.id)} onClick={()=>{
              const next=selected.includes(c.id)?selected.filter(x=>x!==c.id):[...selected,c.id]
              if(next.length>12){toast.error('最多选择 12 篇');return}
              update({examples:next})
            }}>{c.story.title}</button>)}</>}
        </div>
      </Field>
      {n.guidance&&<div className="guidance"><h4>当前偏好</h4><p>{n.guidance}</p></div>}
      {!!n.revisions?.length&&<details className="group"><summary>偏好记录</summary>
        {n.revisions.map((v,i)=><div key={i} className="revision"><small>{formatDate(v.time)} · {v.count} 篇</small><p>{v.text}</p></div>)}</details>}
    </>}
  </>
}
function PromptField({n,update,init=false}:{n:Partial<Station>;update:(p:Partial<Station>)=>void;init?:boolean}){
  const {meta}=useControl()
  return <Field title={init?'初始提示词':'会话提示词'} aux={<button type="button" className="link" onClick={()=>update({prompt:meta.prompts[n.role!]})}>恢复默认</button>}>
    <textarea rows={init?6:18} className="prompt-area" value={n.prompt||''} maxLength={16000} aria-label="会话提示词"
      onChange={e=>update({prompt:e.target.value})} required/>
  </Field>
}
function labelFor(n:Station){
  return ({writer:'新稿交我审阅',editor:'改稿交我审阅',producer:'高清成片交我审阅',desk:'剧本交我审阅',
    out:'输出前交我审阅',douyin:'发布前确认',archive:'发布回执需我确认'})[n.role]
}

export function NodePanel({id}:{id:string}){
  const {state,apply,open,meta}=useControl()
  const current=getNode(state,id)
  const [tab,switchTab]=useState('basic')
  const [patch,edit]=useState<Partial<Station>>({})
  const [remove,confirm]=useState(false)
  const [stop,hold]=useState(false)
  if(!current)return null
  const n={...current,...patch}
  const job=state.jobs[id]
  const update=(values:Partial<Station>)=>edit(prev=>({...prev,...values}))
  const choices=[['basic','参数'],['links','连接']]
  if(n.provider)choices.push(['prompt','提示词'],['learn','偏好'])
  const changed=Object.keys(patch).length>0
  async function save(learn=false){
    if(changed&&!await apply({action:'configure',id,graphRev:state.graphRev,values:patch}))return
    edit({})
    if(learn&& !await apply({action:'learnNow',id},'正在提炼偏好'))return
    if(!learn)toast.success('已保存')
    open(null)
  }
  const canStop=job&&['init','editing','learning','writing','producing','login','account','manage'].includes(job.kind)
  return <PanelFrame title={current.name} submit={()=>save()} guard={()=>!changed||window.confirm('放弃未保存的设置？')}
    extra={<Chip>{meta.roles[n.role]}</Chip>} footer={
      remove?<><button className="btn" type="button" onClick={()=>confirm(false)}>取消</button>
        <button className="btn danger-text" type="button" onClick={async()=>{
          if(await apply({action:'remove',id,graphRev:state.graphRev},'已移出生产线，原会话保留'))open(null)
        }}>确认移出生产线</button></>:<>
        {n.provider&&!job&&<IconButton label="移出生产线" onClick={()=>confirm(true)}><Trash2 size={16}/></IconButton>}
        <div className="grow"/>
        {tab==='learn'&&n.learn&&<button className="btn" type="button" disabled={!!job||!state.cards.some(c=>c.liked)}
          onClick={()=>void save(true)}><Sparkles size={14}/>立即迭代</button>}
        <Submit disabled={!changed}>保存</Submit>
      </>}>
    <div className="segmented full">{choices.map(([k,v])=><button key={k} type="button" aria-pressed={tab===k}
      onClick={()=>switchTab(k)}>{v}</button>)}</div>
    {job&&<div className="live-writing"><LoaderCircle size={16} className="spin"/>{job.phase}
      <Clock since={job.start}/>{canStop&&<button className="link danger-text" type="button" onClick={async()=>{
        if(!stop){hold(true);return}
        await apply({action:'stop',id,job:job.id},'停止请求已发送')
        hold(false)
      }}>{stop?'确认停止':'停止本轮'}</button>}</div>}
    {n.error&&<div className="warning">{n.error}
      {n.blocked&&!job&&<button type="button" className="btn compact" onClick={()=>void apply({action:'unblock',id})}>恢复接单</button>}
      {!n.initialized&&!job&&<button type="button" className="btn compact" onClick={()=>void apply({action:'initialize',id})}><RotateCcw size={14}/>重试</button>}</div>}
    {tab==='basic'&&<>
      <Field title="名称"><input value={n.name} aria-label="名称" required maxLength={22} disabled={!!job} onChange={e=>update({name:e.target.value})}/></Field>
      <div className="group">
        <Toggle title="启用节点" value={n.enabled} change={enabled=>update({enabled})}/>
        {n.role!=='douyin'&&<Toggle title={labelFor(n)} value={n.review} disabled={!!job} change={review=>update({review})}/>}
      </div>
      {n.role==='douyin'&&<PublishNode/>}
      <fieldset disabled={!!job}>
        {n.provider&&<ModelSelector provider={n.provider} model={n.model!} update={update}/>}
        {n.role==='writer'&&<div className="fields-row">
          <Field title="每批篇数"><NumberInput value={n.count!} set={count=>update({count})} label="每批篇数" min={1} max={10}/></Field>
          <Field title="最少字数"><NumberInput value={n.min!} set={min=>update({min})} label="最少字数" min={150} max={1200}/></Field>
          <Field title="最多字数"><NumberInput value={n.max!} set={max=>update({max})} label="最多字数" min={n.min!} max={1500}/></Field>
        </div>}
        {n.role==='producer'&&<StudioControls n={n} update={update}/>}
        {n.role==='producer'&&<div className="fields-row">
          <Field title="目标时长上限（秒）"><NumberInput label="目标时长上限" value={n.seconds!} set={seconds=>update({seconds})} min={20} max={240}/></Field>
          <Field title="成片规格"><div className="readout">1080 × 1920 · 24 fps</div></Field>
        </div>}
        {n.provider&&<Toggle title="按喜欢迭代提示词" value={!!n.learn} change={learn=>update({learn})}/>}
      </fieldset>
      {n.session&&<Field title="工厂会话"><CopyText value={n.session}/></Field>}
      {(n.role==='out'||n.role==='archive')&&<Field title="目录"><CopyText value={meta.folders[n.role]}/>
        <button type="button" className="btn" onClick={()=>void folder(n.role)}><FolderOpen size={16}/>打开目录</button></Field>}
      {n.role==='writer'&&!job&&n.initialized&&<button className="btn" type="button" onClick={()=>open({kind:'batch',id})} disabled={changed}>
        <Sparkles size={15}/>批量创作</button>}
    </>}
    {tab==='links'&&<Connections n={n}/>}
    {tab==='prompt'&&<fieldset disabled={!!job}><PromptField n={n} update={update}/></fieldset>}
    {tab==='learn'&&<fieldset disabled={!!job}><Examples n={n} update={update}/></fieldset>}
  </PanelFrame>
}

export function AddPanel(){
  const {state,meta,open,apply}=useControl()
  const [role,setRole]=useState<Role>('producer')
  const provider:Provider='dsh'
  const [name,rename]=useState('')
  const [p,edit]=useState<Partial<Station>>({})
  const [input,source]=useState('desk')
  const [output,dest]=useState('out')
  const [rejoin,restore]=useState(false)
  const defaultName=(r:Role)=>{
    let i=state.nodes.filter(n=>n.role===r).length+1
    const title=()=>r==='producer'?'扎啤'+i+'号':meta.roles[r]+i+'号'
    while([...state.nodes,...(state.removed||[])].some(n=>n.name===title()))i++
    return title()
  }
  function spot(r:Role){
    const peers=state.nodes.filter(n=>n.role===r)
    const x=peers[0]?.x??(r==='editor'?385:r==='producer'?518:0)
    const nearby=state.nodes.filter(n=>Math.abs(n.x-x)<215)
    const y=nearby.length?Math.max(...nearby.map(n=>n.y))+98:0
    return {x,y}
  }
  function switchRole(r:Role){
    setRole(r);edit({});rename('')
    source(r==='producer'?'desk':r==='editor'?state.nodes.find(x=>x.role==='writer')?.id||'':'')
    dest(r==='producer'?'out':'desk')
  }
  const inputs=state.nodes.filter(x=>meta.successors[x.role].includes(role))
  const outputs=state.nodes.filter(x=>meta.successors[role].includes(x.role))
  const options=(arr:Station[]):Option[]=>[['','不连接'],...arr.map(n=>[n.id,n.name] as Option)]
  const values={role,provider,name:name||defaultName(role),model:meta.providers[provider][0],effort:'high',
    prompt:meta.prompts[role],review:role==='editor'||(role==='writer'&&output!=='desk'),...p}
  async function submit(){
    if(await apply({action:'add',graphRev:state.graphRev,...values,...spot(role),input,output,insert:role==='editor'},
      '正在创建会话'))open(null)
  }
  return <PanelFrame title="添加节点" submit={submit} footer={!rejoin&&<>
    <span className="muted">DSH 新会话</span>
    <div className="grow"/><Submit disabled={!values.name.trim()}>创建并初始化</Submit></>}>
    {!!state.removed?.length&&<div className="segmented">
      <button type="button" aria-pressed={!rejoin} onClick={()=>restore(false)}>新会话</button>
      <button type="button" aria-pressed={rejoin} onClick={()=>restore(true)}>已移出</button>
    </div>}
    {rejoin?state.removed?.map(n=><div className="connection" key={n.id}><StationIcon n={n}/>{n.name}<div className="grow"/>
      <button type="button" className="btn" onClick={async()=>{
        if(await apply({action:'recover',graphRev:state.graphRev,id:n.id,...spot(n.role)}))open(null)}}>恢复</button></div>):
      <>
        <div className="segmented full">{(['producer','writer','editor'] as Role[]).map(r=>
          <button type="button" key={r} aria-pressed={role===r} onClick={()=>switchRole(r)}>{meta.roles[r]}</button>)}
        </div>
        <div className="fields-row">
          <Field title="名称"><input aria-label="节点名称" value={name} placeholder={defaultName(role)} maxLength={22} onChange={e=>rename(e.target.value)}/></Field>
        </div>
        <ModelSelector provider={provider} model={values.model} update={v=>edit({...p,...v})}/>
        {role==='producer'&&<StudioControls n={values} update={v=>edit({...p,...v})}/>}
        <div className="fields-row">
          {role!=='writer'&&<Field title="上游"><Choice label="上游" options={options(inputs)} value={input} onChange={source}/></Field>}
          <Field title="下游"><Choice label="下游" options={options(outputs)} value={output} onChange={dest}/></Field>
        </div>
        {role==='editor'&&state.edges.some(e=>e.source===input&&e.target===output)&&
          <small>{getNode(state,input)?.name} → {values.name} → {getNode(state,output)?.name}</small>}
        <Toggle title={labelFor(values as Station)} value={values.review} change={review=>edit({...p,review})}/>
        <Toggle title="按喜欢迭代提示词" value={!!values.learn} change={learn=>edit({...p,learn})}/>
        <PromptField init n={values} update={v=>edit({...p,...v})}/>
      </>}
  </PanelFrame>
}

export function Settings(){
  const {state,meta,apply,open}=useControl()
  const [limit,change]=useState(state.limit)
  const [number,set]=useState(state.nextNumber)
  async function save(){
    if(await apply({action:'settings',limit,...(number===state.nextNumber?{}:{nextNumber:number})},'已保存'))open(null)
  }
  return <PanelFrame title="工厂设置" small submit={save} footer={<>
    <button type="button" className="btn clear" disabled={!!Object.keys(state.jobs).length} onClick={()=>window.parent.postMessage({kind:'zhapi:workspace'},location.origin)}><FolderOpen size={15}/>切换目录</button>
    <div className="grow"/><Submit>保存</Submit></>}>
    <div className="fields-row">
      <Field title="并行制作上限"><NumberInput value={limit} min={1} max={16} set={change} label="并行制作上限"/></Field>
      <Field title="下一编号"><NumberInput value={number} min={Math.max(0,...state.cards.map(c=>c.number||0))+1} max={9999999} set={set} label="下一编号"/></Field>
    </div>
    <div className="group">
      {(['out','archive'] as const).map(k=><Field key={k} title={meta.roles[k]}
        aux={<button type="button" className="link" onClick={()=>void folder(k)}>打开</button>}><CopyText value={meta.folders[k]}/></Field>)}
      <div className="row spread"><small>可用空间</small><small>{(meta.free/1073741824).toFixed(1)} GB</small></div>
    </div>
    <Field title="工作目录"><CopyText value={meta.root}/></Field>
  </PanelFrame>
}
export function Events(){
  const {state,open}=useControl()
  return <PanelFrame title="运行记录">
    <div className="event-list">{state.events.map(e=><button type="button" key={e.id}
      className={'event '+e.kind} onClick={()=>e.card&&open({kind:'detail',id:e.card})} disabled={!e.card}>
      <CircleDot size={14}/><span><small>{formatDate(e.time)}</small>{e.text}</span>
      {e.card&&<ChevronRight size={16}/>}</button>)}</div>
  </PanelFrame>
}
