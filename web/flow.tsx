import {memo, useCallback, useEffect, useMemo, useRef, useState} from 'react'
import {
  ReactFlow, ReactFlowProvider, BaseEdge, Handle, Position, getBezierPath,
  useNodesInitialized, useNodesState, useReactFlow, Background, BackgroundVariant,
} from '@xyflow/react'
import type {Node, NodeProps, Edge, EdgeProps, Connection} from '@xyflow/react'
import {AlertCircle, Archive, Boxes, CheckCheck, Clapperboard, FilePenLine, FolderOpen,
  Heart, LoaderCircle, Maximize2, Minimize2, Minus, Network, Pause, Plus, Scan, Workflow} from 'lucide-react'
import {toast} from 'sonner'
import {getCard, getNode, IconButton, inReview, modelText, useControl} from './ui'
import type {Station, State, Wire} from './ui'

type Tile = Node<{id:string},'station'>
type Cable = Edge<{wire:Wire; hot:boolean},'cable'>
export function DouyinMark({size=22}:{size?:number}){
  const shape='M13 2h3.6c.3 3 2.1 4.8 5.1 5.2v3.7a9.7 9.7 0 0 1-5.1-1.7v6.2a6.8 6.8 0 1 1-7.7-6.7v3.8a3.1 3.1 0 1 0 4.1 2.9z'
  return <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
    <path fill="#6edcd8" transform="translate(-1 -0.6)" d={shape}/>
    <path fill="#ff506b" transform="translate(1 0.6)" d={shape}/><path fill="#fff" d={shape}/>
  </svg>
}

export function StationIcon({n,index=0}:{n:Partial<Station>;index?:number}){
  if(n.role==='producer'){
    const styles=[['#f6eee3','#ae6435'],['#e6efed','#287369'],['#edeaf6','#736098']]
    const [background,color]=styles[Math.max(index,0)%styles.length]
    return <span className="station-icon" style={{background,color}}><Clapperboard size={21}/></span>
  }
  return <span className={'station-icon '+n.role}>
    {n.role==='writer'?<Boxes/>:
      n.role==='desk'?<CheckCheck/>:n.role==='editor'?<FilePenLine/>:n.role==='out'?<FolderOpen/>:n.role==='douyin'?<DouyinMark/>:<Archive/>}
  </span>
}
function subtitle(n:Station,state:State){
  const active=state.jobs[n.id]
  if(active)return (active.card?getCard(state,active.card)?.story.title+' · ':'')+active.phase
  if(!n.enabled)return '已暂停'
  if(!n.initialized)return '待初始化'
  if(n.error)return '需处理'
  const c=state.cards
  if(n.role==='producer')return n.director==='本地分镜'?'本地分镜 · 空闲':modelText(n)+' · 空闲'
  if(n.role==='writer')return modelText(n)+' · '+n.count+' 篇'
  if(n.role==='editor')return modelText(n)+' · 空闲'
  if(n.role==='douyin'){
    const p=state.publishing
    if(!p.connected)return p.account?'需重新登录':'连接账号'
    return n.review?'逐片确认':p.mode==='now'?'新片自动发布':'每日 '+p.slots.join(' / ')
  }
  if(n.role==='desk'){
    const count=c.filter(x=>x.at===n.id&&inReview(x)).length
    return count?count+' 篇待审':n.review?'人工审阅':'自动通过'
  }
  if(n.role==='out'){
    const count=c.filter(x=>['ready','receipt'].includes(x.state)).length
    return count?count+' 部成片':'1080 × 1920'
  }
  const total=c.filter(x=>x.state==='published').length
  return total?total+' 部成片':'发布归档'
}
const StationTile=memo(function StationTile({id}:NodeProps<Tile>){
  const {state,frames}=useControl()
  const n=getNode(state,id)
  if(!n)return null
  const busy=state.jobs[id]
  const index=state.nodes.filter(x=>x.role==='producer').findIndex(x=>x.id===id)
  const isOff=!n.enabled
  const progress=busy&&frames[busy.id]
  const detail=progress?progress.frames+' / '+progress.total+' 帧':subtitle(n,state)
  return <div className={'station '+n.role+(busy?' busy':'')+(isOff?' off':'')+(n.error?' error':'')} data-node={id}>
    {n.role!=='writer'&&<Handle type="target" position={Position.Left}/>}
    <StationIcon n={n} index={index}/>
    <span className="station-text">
      <strong title={n.name}>{n.name}</strong>
      <span title={detail}>{busy?<LoaderCircle className="spin" size={12}/>:isOff?<Pause size={11}/>:n.error?<AlertCircle size={12}/>:
        n.role==='producer'?<i className="led"/>:null}{detail}</span>
    </span>
    {n.learn&&<Heart className="node-heart" size={12} fill="currentColor"/>}
    {n.role!=='archive'&&<Handle type="source" position={Position.Right}/>}
  </div>
})
function FactoryCable({sourceX,sourceY,targetX,targetY,sourcePosition,targetPosition,id,data}:EdgeProps<Cable>){
  const [path] = getBezierPath({sourceX,sourceY,targetX,targetY,sourcePosition,targetPosition,curvature:.43})
  const style = data?.wire.enabled?'':' muted'
  return <BaseEdge id={id} path={path} interactionWidth={18} className={'cable'+style+(data?.hot?' hot':'')}/>
}
const tiles = {station:StationTile}
const cables = {cable:FactoryCable}
const positions=(state:State):Tile[]=>state.nodes.map(n=>({type:'station',id:n.id,position:{x:n.x,y:n.y},
  data:{id:n.id},ariaLabel:n.name+' 节点',width:188,height:70}))
function layout(state:State){
  const d=new Map<string,number>()
  function depth(id:string):number {
    if(d.has(id))return d.get(id)!
    const inbound=state.edges.filter(e=>e.target===id)
    const lvl=inbound.length?1+Math.max(...inbound.map(e=>depth(e.source))):
      ({writer:0,desk:1,editor:1,producer:2,out:3,douyin:4,archive:5}[getNode(state,id)!.role])
    d.set(id,lvl)
    return lvl
  }
  const groups:Station[][]=[]
  for(const n of state.nodes)(groups[depth(n.id)]??=[]).push(n)
  const height=Math.max(...groups.filter(Boolean).map(g=>g.length))
  return groups.flatMap((g,i)=>g.map((n,j)=>({id:n.id,x:260*i,y:(j+(height-g.length)/2)*98})))
}
export function Flow(){
  return <ReactFlowProvider><Canvas/></ReactFlowProvider>
}
function Canvas(){
  const {state,meta,open,apply}=useControl()
  const [expanded,setExpanded]=useState(false)
  const [nodes,setNodes,onChange]=useNodesState<Tile>(positions(state))
  const canvas=useRef<HTMLDivElement>(null)
  const [scale,setScale]=useState(100)
  const live=useNodesInitialized()
  const {fitView,zoomIn,zoomOut,screenToFlowPosition}=useReactFlow<Tile,Cable>()
  const fit=useCallback((animate=true)=>{
    const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches || document.body.dataset.key==='true'
    void fitView({minZoom:.14,maxZoom:1.1,padding:.065,duration:animate&&!reduced?240:0})
  },[fitView])
  useEffect(()=>{
    setNodes(positions(state))
  },[state.graphRev,setNodes])
  useEffect(()=>{
    if(!live||!canvas.current)return
    let frame=0
    const observer=new ResizeObserver(()=>{
      cancelAnimationFrame(frame)
      frame=requestAnimationFrame(()=>fit(false))
    })
    observer.observe(canvas.current)
    return ()=>{observer.disconnect();cancelAnimationFrame(frame)}
  },[live,fit,state.nodes.length])
  useEffect(()=>{
    if(!expanded)return
    function escape(e:KeyboardEvent){if(e.key==='Escape'&&!document.querySelector('[role=dialog]'))setExpanded(false)}
    window.addEventListener('keydown',escape)
    return()=>window.removeEventListener('keydown',escape)
  },[expanded])
  const edges=useMemo<Cable[]>(()=>state.edges.map(w=>{
    const src=getNode(state,w.source)!,dst=getNode(state,w.target)!
    return {id:w.source+'-'+w.target,type:'cable',source:w.source,target:w.target,
      data:{wire:{...w,enabled:w.enabled&&src.enabled&&dst.enabled},hot:w.enabled&&!!(state.jobs[w.source]||state.jobs[w.target])}}
  }),[state])
  function saveEdges(link:Connection){
    const {source,target}=link
    const a=getNode(state,source),b=getNode(state,target)
    if(!a||!b||!meta.successors[a.role].includes(b.role)){toast.error('两端的内容类型不匹配');return}
    void apply({action:'connect',source,target,graphRev:state.graphRev})
  }
  async function move(items:{id:string;x:number;y:number}[]){
    if(!await apply({action:'move',positions:items,graphRev:state.graphRev}))setNodes(positions(state))
  }
  function add(){
    const rect=canvas.current!.getBoundingClientRect()
    const point=screenToFlowPosition({x:rect.left+rect.width/2,y:rect.top+rect.height/2})
    open({kind:'add',x:point.x-94,y:point.y-35})
  }
  return <section aria-label="生产线" className={'flow-shell'+(expanded?' expanded':'')}>
    <header className="flow-head">
      <div className="row"><Workflow size={18}/><h2>生产线</h2>
        <button className="add-node" onClick={add}><Plus size={15}/>添加节点</button>
      </div>
      <div className="row toolset">
        <IconButton label="自动排列" onClick={async()=>{await move(layout(state));requestAnimationFrame(()=>fit())}}><Network size={16}/></IconButton>
        <div className="divider"/>
        <IconButton label="缩小" onClick={()=>void zoomOut()}><Minus size={15}/></IconButton>
        <button className="zoom" onClick={()=>fit()} title="适应画布">{scale}%</button>
        <IconButton label="放大" onClick={()=>void zoomIn()}><Plus size={15}/></IconButton>
        <IconButton label="适应画布" onClick={()=>fit()}><Scan size={16}/></IconButton>
        <div className="divider"/>
        <IconButton label={expanded?'收起画布':'展开画布'} onClick={()=>setExpanded(!expanded)}>
          {expanded?<Minimize2 size={16}/>:<Maximize2 size={16}/>}
        </IconButton>
      </div>
    </header>
    <div ref={canvas} className="graph">
      <ReactFlow<Tile,Cable> nodes={nodes} edges={edges} nodeTypes={tiles} edgeTypes={cables}
        onNodesChange={onChange} onNodeClick={(_,n)=>open({kind:'node',id:n.id})}
        onConnect={saveEdges} onEdgeClick={(_,e)=>open({kind:'wire',source:e.source,target:e.target})}
        onNodeDragStop={(_,__,list)=>void move(list.map(n=>({id:n.id,...n.position})))}
        onMoveEnd={(_,v)=>setScale(Math.round(v.zoom*100))} nodeClickDistance={5} nodeDragThreshold={5}
        zoomOnScroll={expanded} preventScrolling={expanded} zoomOnDoubleClick={false} selectNodesOnDrag={false}
        minZoom={.14} maxZoom={1.8} panOnDrag snapToGrid snapGrid={[6,6]} connectOnClick
        proOptions={{hideAttribution:true}} fitView fitViewOptions={{maxZoom:1.1,padding:.065}}
        deleteKeyCode={null} nodesConnectable elementsSelectable={false} connectionLineStyle={{stroke:'#24866e',strokeWidth:2}}>
        <Background color="#d6dbd6" gap={17} size={1.02} variant={BackgroundVariant.Dots}/>
      </ReactFlow>
    </div>
    {expanded&&<span className="expand-label"><Clapperboard size={15}/>扎啤工厂</span>}
  </section>
}
