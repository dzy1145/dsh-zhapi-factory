import {createContext, useContext, useEffect, useState} from 'react'
import type {ReactNode, ButtonHTMLAttributes, FormEvent} from 'react'
import {Dialog} from '@base-ui/react/dialog'
import {Heart, X, Check, LoaderCircle, Copy, ChevronDown} from 'lucide-react'
import {toast} from 'sonner'

export type Role = 'writer'|'editor'|'producer'|'desk'|'out'|'douyin'|'archive'
export type Mode = 'native'|'local'|'now'
export type Post = {
  id:string; title:string; caption:string; account:string; mode:Mode; when:number; start:number; created:number;
  status:'queued'|'uploading'|'submitting'|'scheduled'|'submitted'|'review'|'uncertain'|'rejected'|'error'|'cancelled'|'published';
  error:string; nextCheck:number; automatic:boolean; checked?:number; verified?:number; videoId?:string; evidence?:string
}
export type Publishing = {
  id:string; alias:string; auto:boolean; blocked:boolean; removed?:boolean
  account:string; connected:boolean; verified:number; version:number; mode:Mode; slots:string[];
  title:string; caption:string; error:string
}
export type Provider = 'dsh'
export type Station = {
  id:string; name:string; role:Role; x:number; y:number; enabled:boolean; review:boolean;
  initialized:boolean; blocked?:boolean; last:number; error:string; version:number; provider?:Provider; model?:string;
  director?:string;voice?:string;quality?:string;effort?:string; prompt?:string; session?:string; learn?:boolean; examples?:string[]; guidance?:string;
  count?:number; min?:number; max?:number; seconds?:number; revisions?:{time:number;text:string;count:number}[]
}
export type Wire = {source:string; target:string; enabled:boolean}
export type Story = {title:string; rule:string; narration:string; scenes:string[]}
export type Card = {
  id:string; state:string; story:Story; liked:boolean; created:number; updated?:number; likedAt?:number;
  at?:string; source?:string; target?:string; version:number; versions?:Story[]; number?:number; order:number;
  producer:string; hash?:string; error?:string; phase?:string; filename?:string; seconds?:number; size?:number; original?:string;
  backup?:string; preserved?:string[]; failedStep?:string; failedNode?:string; publishedAt?:number; confirmed?:boolean; fileIssue?:string
  post?:Post;posts?:Record<string,Post>;publishIssue?:string;publishIssues?:Record<string,string>;relocated?:boolean
}
export type Work = {id:string; kind:string; start:number; card?:string; phase:string; count?:number; node:string; accountId?:string}
export type State = {
  rev:number; graphRev:number; paused:boolean; limit:number; nextNumber:number; publishing:Publishing
  accounts:Record<string,Publishing>; accountId:string
  nodes:Station[]; edges:Wire[]; cards:Card[]; jobs:Record<string,Work>; removed?:Station[];
  events:{id:string; time:number; text:string; kind:string; card?:string}[]
}
export type Meta = {
  roles:Record<Role,string>; successors:Record<Role,Role[]>; providers:Record<Provider,string[]>; automatic:string
  efforts:string[]; prompts:Record<string,string>; folders:Record<'out'|'archive', string>; free:number; root:string
}
export type Tab = 'work'|'queue'|'library'|'likes'|'publish'
export type Panel =
  | {kind:'account'}
  | {kind:'rules'}
  | {kind:'post'; ids:string[]}
  | {kind:'track'; id:string}
  | {kind:'node'; id:string}
  | {kind:'detail'; id:string; edit?:boolean}
  | {kind:'wire'; source:string; target:string}
  | {kind:'add'; x?:number; y?:number}
  | {kind:'batch'; id?:string}
  | {kind:'settings'|'events'|'manual'}
export type Cmd = Record<string,unknown> & {action:string}
export type Control = {
  state:State; meta:Meta; panel:Panel|null; open:(p:Panel|null)=>void; go:(tab:Tab,sub?:string)=>void
  frames:Record<string,{frames:number;total:number}>
  apply:(req:Cmd, message?:string)=>Promise<boolean>; pending:boolean
}
export const Context = createContext<Control|null>(null)
export const useControl = () => useContext(Context)!
export const badge:Record<string,string> = {history:'过往作品',review:'待审阅',filmReview:'成片待审',queued:'排队中',
  editing:'改稿中',producing:'制作中',checking:'验收中',copying:'核验原片',delivering:'正在输出',ready:'待发布',receipt:'待归档',
  archiving:'转移中',published:'已发布',rejected:'已退回',failed:'需处理'}
export const inQueue = (c:Card)=>['queued','producing','editing','checking','copying','delivering','failed','archiving'].includes(c.state)
export const inReview = (c:Card)=>['review','filmReview'].includes(c.state)
export const pad = (n:number)=>String(n).padStart(3,'0')
export const count = (s:string)=>(s.match(/[\p{L}\p{N}]/gu)??[]).length
export function duration(t:number){
  const sec=Math.round(t)
  return Math.floor(sec/60)+'′'+String(sec%60).padStart(2,'0')+'″'
}
export const formatDate = (value:number) => new Date(value).toLocaleString('zh-CN',{
  month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'})
export function modelText(n:Partial<Station>) {
  return n.model==='自动'||!n.model?'DSH':n.model.split(' / ').at(-1)!.replace(/^deepseek-/i,'')
}
export function getNode(s:State,id?:string){return s.nodes.find(n=>n.id===id)}
export function getCard(s:State,id?:string){return s.cards.find(c=>c.id===id)}
export function command(c:Card,action:string,extra:Record<string,unknown>={}):Cmd {
  return {action,id:c.id,version:c.version,...extra}
}
const token = document.querySelector<HTMLMetaElement>('meta[name="factory-key"]')!.content
export async function api(path:string, body?:unknown, signal?:AbortSignal){
  const r=await fetch('./api/'+path, {headers:{'X-Factory':token,'Content-Type':'application/json'},
    method:body?'POST':'GET',body:body?JSON.stringify(body):undefined,signal})
  if(r.status===204)return null
  const obj=await r.json()
  if(!r.ok)throw Error(obj.error || '请求失败')
  return obj
}
export async function folder(where:string,card?:string){
  try{await api('folder',{folder:where,card})}catch(e){toast.error((e as Error).message)}
}

export function IconButton({label,className='',children,...props}:ButtonHTMLAttributes<HTMLButtonElement>&{label:string}){
  return <button type="button" className={'icon '+className} aria-label={label} title={label} {...props}>{children}</button>
}
export function Like({c}:{c:Card}){
  const {apply}=useControl()
  return <IconButton label={c.liked?'取消喜欢':'喜欢'} aria-pressed={c.liked} className={'like '+(c.liked?'on':'')}
    onClick={e=>{e.stopPropagation();void apply(command(c,'like',{liked:!c.liked}))}}>
    <Heart size={18} fill={c.liked?'currentColor':'none'}/></IconButton>
}
export function Chip({children,tone=''}:{children:ReactNode;tone?:string}){
  return <span className={'chip '+tone}>{children}</span>
}
export function Choice({options,value,onChange,label,disabled=false}:{
  options:[string,string][];value:string;onChange:(value:string)=>void;label:string;disabled?:boolean}){
  return <label className="select-wrap"><select aria-label={label} value={value} disabled={disabled}
    onChange={e=>onChange(e.target.value)}>{options.map(([k,v])=><option key={k} value={k}>{v}</option>)}</select><ChevronDown size={14}/></label>
}
export function Field({title,children,aux}:{title:string;children:ReactNode;aux?:ReactNode}){
  return <div className="field"><div className="label"><span>{title}</span>{aux}</div>{children}</div>
}
export function Toggle({title,value,change,disabled=false}:{title:string;value:boolean;change:(v:boolean)=>void;disabled?:boolean}){
  return <button type="button" className="toggle-row" role="switch" aria-checked={value} disabled={disabled}
    onClick={()=>change(!value)}><span>{title}</span><i className="toggle"/></button>
}
export function CopyText({value}:{value:string}){
  return <div className="copy-text"><span title={value}>{value}</span>
    <IconButton label="复制" onClick={()=>navigator.clipboard.writeText(value).then(()=>toast.success('已复制'),()=>toast.error('复制失败'))}><Copy size={14}/></IconButton></div>
}
export function Empty({text}:{text:string}){
  return <div className="empty">{text}</div>
}
export function PanelFrame({title,children,footer,small=false,wide=false,submit,extra,css='',guard}:{
  title:ReactNode;children:ReactNode;footer?:ReactNode;small?:boolean;wide?:boolean;extra?:ReactNode;css?:string
  submit?:(e:FormEvent)=>void;guard?:()=>boolean}){
  const {open}=useControl()
  return <Dialog.Root open onOpenChange={(v)=>{if(!v&&(!guard||guard()))open(null)}}>
    <Dialog.Portal>
      <Dialog.Backdrop className="overlay"/>
      <Dialog.Popup className={'dialog '+(small?'modal ':'drawer ')+(wide?'wide ':'')+css} aria-describedby={undefined}>
        <form onSubmit={e=>{e.preventDefault();submit?.(e)}}>
          <header className="dialog-head"><Dialog.Title>{title}</Dialog.Title><div className="row actions">{extra}
            <Dialog.Close className="icon" aria-label="关闭"><X size={19}/></Dialog.Close></div></header>
          <div className="dialog-body">{children}</div>
          {footer&&<footer className="dialog-foot">{footer}</footer>}
        </form>
      </Dialog.Popup>
    </Dialog.Portal>
  </Dialog.Root>
}
export function Submit({children,disabled=false}:{children:ReactNode;disabled?:boolean}){
  const {pending}=useControl()
  return <button className="btn primary" type="submit" disabled={pending||disabled}>
    {pending?<LoaderCircle size={16} className="spin"/>:<Check size={16}/>}{children}</button>
}
export function Clock({since}:{since:number}){
  const [t,update]=useState(Date.now())
  useEffect(()=>{const id=setInterval(()=>update(Date.now()),1000);return()=>clearInterval(id)},[])
  return <span className="clock">{duration(Math.max(0,t-since)/1000)}</span>
}
