import type {Story} from './ui'

// Small editorial illustrations use the story's props. They are never exported as film frames.
function Couch(){
  return <>
    <path d="M28 72L26 85h7l4-13m51 0 4 13h7l-2-14" fill="#be8257"/>
    <path d="M22 64V42q0-16 15-16h47q15 0 15 16v24Z" fill="#efb177"/>
    <path d="M27 58V43q0-11 10-11h19q5 0 5 10v17m0 0V42q0-10 6-10h16q11 0 11 12v15" fill="#ffce93"/>
    <path d="M29 68q0-15 7-15h20q5 0 5 6v7m0-7q0-6 6-6h22q6 0 6 15" fill="#ffe1b2"/>
    <path d="M19 49q-7 1-6 11l3 11q0 7 9 7h72q8 0 9-7l2-11q2-10-6-11-7-1-9 5l-3 10H32l-3-10q-2-6-10-5Z" fill="#ea9f69"/>
    <path d="M24 69h68m-55 3h45" stroke="#ffe1ae" strokeWidth="2"/>
    <path d="M62 24h25q15 0 15 18v4q10 0 9 12l-2 14q-1 10-12 10H62" strokeDasharray="3 4" fill="#fff7e7" opacity=".6"/>
    <path d="M88 30C80 15 92 7 99 24" fill="none"/>
    <g transform="rotate(25 99 30)">
      <path d="m86 24 9-9h12l9 9v25H86Z" fill="#fff6df"/>
      <circle cx="101" cy="21" r="1.6" fill="currentColor"/>
      <path d="m95 27 6 8 6-8m-11 7h10m-10 5h10m-5-4v9" stroke="#ca6547" strokeWidth="2.8"/>
    </g>
  </>
}
function Loudspeaker(){
  return <g transform="rotate(-12 60 50)">
    <path d="M25 54h16l4 25q-9 8-14 1Z" fill="#587c86"/>
    <path d="m35 58 2 10m-1 6 1 3" stroke="#b7d8dc"/>
    <path d="M19 37c-10 0-10 25 0 25h14V37Z" fill="#688e99"/>
    <path d="M29 34h15q17 0 38-14v58Q62 64 44 64H29c-12 0-12-30 0-30Z" fill="#eef6ed"/>
    <path d="M30 34h14v30H30c-12 0-12-30 0-30Z" fill="#7eafa8"/>
    <path d="M48 56q15 1 28 10" stroke="#bbd4ca" strokeWidth="5"/>
    <ellipse cx="83" cy="49" rx="15" ry="31" fill="#79b7ad"/>
    <ellipse cx="85" cy="49" rx="10" ry="24" fill="#55847f"/>
    <path d="M79 43h5q4 0 5 6t-4 7h-8" fill="#fce4ac"/>
    <path d="m104 37 7-5m-5 15h13m-15 11 8 4" strokeWidth="3"/>
    <path d="M28 41v7m7-7v7" stroke="#ecf6ee"/>
  </g>
}
function Cut(){
  return <g transform="rotate(-9 65 51)">
    <path d="M15 51Q38 9 78 27q15 4 28-9C96 46 60 32 49 34Q28 35 15 51Z" fill="#846a54"/>
    <path d="M32 61c17-37 54 8 79-21Q98 64 73 57T32 61Z" fill="#a17f6a"/>
    <path d="M27 39q12-11 34-10m16 3q15 3 23-5" stroke="#e9d2b0"/>
    <path d="M45 65Q81 34 111 15q-2 11-13 18L51 70Z" fill="#edf1f1"/>
    <path d="M51 77Q69 39 67 10q6 7 6 17c0 17-7 32-14 51Z" fill="#d8e1ee"/>
    <path d="M50 66q-2 16-18 10c-20-8-4-30 11-19q7 5 7 9Zm-7 0q0-5-6-6c-7-2-11 8-3 10q7 3 9-4Z" fill="#db887d" fillRule="evenodd"/>
    <path d="M55 70q19-5 20 11c1 15-26 15-26-1q0-7 6-10Zm3 6c-9 7 7 14 10 6q0-8-10-6Z" fill="#ed9f95" fillRule="evenodd"/>
    <circle cx="65" cy="50" r="3.4" fill="#ffcf6d"/>
  </g>
}
function Bottle(){
  return <>
    <g transform="rotate(12 85 58)">
      <path d="M54 29h56v44H54Z" fill="#83af8a"/>
      <path d="M54 29h56v33H54Z" fill="#b5d6ab"/>
      <path d="M60 39l6-5h31l7 5v13l-7 5H66l-6-5Z" fill="#e2edbd"/>
      <path d="M67 43v5m31-5v5M62 66h47m-47 3h47"/>
      <path d="M77 29h12v44H77Z" fill="#f2d082"/>
    </g>
    <g transform="rotate(-19 46 50)">
      <path d="M32 41q0-12 8-15c4-3-3-13 6-13s3 10 7 13q8 3 8 15Z" fill="#f2c57c"/>
      <rect x="28" y="37" width="38" height="50" rx="12" fill="#fff4d2"/>
      <path d="M29 50q9-5 18 1t17-3M52 59h11M55 65h8m-11 6h11m-8 6h7"/>
      <rect x="26" y="34" width="42" height="11" rx="3" fill="#ef9e8b"/>
      <path d="M35 54v18" stroke="white" strokeWidth="5"/>
    </g>
  </>
}
function Vault(){
  return <g transform="rotate(4 64 52)">
    <path d="M32 18h62l13 9v54l-12 6H30Z" fill="#8197a7"/>
    <rect x="18" y="18" width="75" height="69" rx="9" fill="#c7d6dd"/>
    <rect x="24" y="24" width="63" height="56" rx="6" fill="#8197a7"/>
    <circle cx="55" cy="52" r="23" fill="#ebf1f1"/>
    <circle cx="55" cy="52" r="12" fill="#b8cdd7"/>
    <path d="M55 35v34M37 52h36m-30-12 24 24m-24 0 24-24" strokeWidth="3"/>
    <circle cx="55" cy="52" r="7" fill="#eac486"/>
    <path d="M79 34h10v10H79Zm0 26h10v10H79Z" fill="#e9eff6"/>
    <path d="M88 10v-6m7 8 7-7m-3 14h8"/>
    <g fill="#f9cb6e"><rect x="85" y="76" width="30" height="8" rx="4"/>
      <rect x="85" y="69" width="30" height="8" rx="4"/><ellipse cx="100" cy="69" rx="15" ry="4" fill="#ffe8a1"/></g>
  </g>
}
function ClockFace(){
  return <g transform="rotate(12 62 50)">
    <path d="m43 23-10-8m50 9 9-10M57 18h11v-8H57ZM39 77l-4 10m49-9 6 10" strokeWidth="4"/>
    <path d="M17 30q5-22 28-19L20 35Zm65-19q20-2 28 20l-5 5Z" fill="#e39677"/>
    <circle cx="63" cy="52" r="35" fill="#90bcb5"/><circle cx="63" cy="52" r="28" fill="#fffaee"/>
    <path d="M63 28v4m0 40v4M39 52h5m39 0h4M52 38l11 14 13-8" strokeWidth="3"/>
    <path d="M63 52 52 69" stroke="#d3805f" strokeWidth="2"/>
    <circle cx="63" cy="52" r="3" fill="currentColor"/>
  </g>
}
function Slate(){
  return <g transform="rotate(-10 63 53)">
    <rect x="23" y="37" width="81" height="50" rx="5" fill="#557b7a"/>
    <path d="M23 38h81v12H23ZM23 26l79-13 2 12-81 13Z" fill="#fcf6e2"/>
    <path d="M38 38 50 50m13-12 12 12m12-12 12 12M35 36 45 22m15 10 10-14m14 10 9-13" strokeWidth="6"/>
    <path d="M35 61h56m-56 10h56" stroke="#f4f1dc"/>
    <circle cx="29" cy="32" r="2" fill="currentColor"/>
  </g>
}
function Suitcase(){
  return <g transform="rotate(-7 64 50)">
    <path d="M47 32V19q0-6 6-6h22q6 0 6 6v13h-7V21H54v11Z" fill="#efb871"/>
    <rect x="21" y="29" width="87" height="52" rx="10" fill="#79a8b9"/>
    <rect x="21" y="27" width="82" height="49" rx="9" fill="#afd3d7"/>
    <path d="M33 32h38M26 40v16" stroke="#eaf6ec"/>
    <path d="M36 27h8v49h-8zm45 0h8v49h-8z" fill="#efb871"/>
    <path d="M35 47h10v9H35zm45 0h10v9H80z" fill="#fff2c8"/>
    <circle cx="62" cy="49" r="11" fill="#f9f2de"/>
    <path d="m55 52 5-6 3 3 4-4 3 7Z" fill="#659d93" strokeWidth="1.4"/>
    <path d="M31 82v4h8v-4m50 0v4h8v-4" fill="#537e86"/>
  </g>
}
function Umbrella(){
  return <g transform="rotate(12 64 51)">
    <path d="M64 12v63c0 16 20 15 20 1" strokeWidth="5"/>
    <path d="M64 12v63c0 16 20 15 20 1" stroke="#ffe4a3" strokeWidth="2"/>
    <path d="M17 57c4-52 89-57 94 0q-13-12-24 0-11-12-23 0-12-12-24 0-9-12-23 0Z" fill="#7eabd9"/>
    <path d="M40 57q2-28 24-40v40q-12-12-24 0Zm47 0q-2-28-23-40c25 0 44 16 47 40q-13-12-24 0Z" fill="#bad9e9"/>
    <path d="m27 21-2 7m17-19-2 7m53-7-2 7m15 6-2 7M33 66l-2 6m65-10-2 6" strokeWidth="3" stroke="#729db8"/>
  </g>
}
function Book(){
  return <g transform="rotate(-8 65 50)">
    <path d="M15 26H115V79Q88 72 65 81q-24-8-50-1Z" fill="#c08861"/>
    <path d="M19 21q24-9 46 4 20-11 46-4v53q-24-8-46 4-24-11-46-4Z" fill="#fffae7"/>
    <path d="M65 25v53M30 33q14-4 25 1M30 44q14-4 25 1M30 55q12-4 18 0M75 51q12-6 25-4M75 62q12-5 25-4" strokeWidth="2" opacity=".66"/>
    <path d="M87 18v26l7-5 6 4V18Z" fill="#e48378"/>
  </g>
}
const motifs = [
  {pattern:/雨|伞|天气|云朵|雪花/,draw:Umbrella,tint:'#deedf5',ink:'#425f77'},
  {pattern:/手提箱|行李|车站|班车|车票|旅行|失物|乘客|火车|列车/,draw:Suitcase,tint:'#e6f1ec',ink:'#415b5b'},
  {pattern:/书店|书本|图书|日记|故事|作业|考试|学校|教室|课本/,draw:Book,tint:'#f4e7df',ink:'#76503b'},
  {pattern:/房子|住宅|房租|家具|沙发/,draw:Couch,tint:'#f8e8d9',ink:'#805136'},
  {pattern:/喇叭|说话|听见|声音|名字|撒谎|说谎|广播/,draw:Loudspeaker,tint:'#e0f0ea',ink:'#335e59'},
  {pattern:/发梢|头发|剪|理发|记忆/,draw:Cut,tint:'#eee8f4',ink:'#654c66'},
  {pattern:/出生|怀孕|婴儿|家长|小孩/,draw:Bottle,tint:'#f5e6e5',ink:'#705341'},
  {pattern:/银行|富豪|存款|钱|金库|钻石/,draw:Vault,tint:'#e4ecf5',ink:'#435a6b'},
  {pattern:/时间|小时|分钟|昨天|未来|明天|年龄|秒针|闹钟|时钟|星期|迟到|日历|假期/,draw:ClockFace,tint:'#f6efd8',ink:'#70523b'}
]
export function Art({story}:{story:Story}){
  const chosen = motifs.find(m=>m.pattern.test(story.title))??motifs.find(m=>m.pattern.test(story.rule))??
    {draw:Slate,tint:'#e7eee8',ink:'#31514c'}
  const Draw=chosen.draw
  return <div className="art" aria-hidden="true" style={{color:chosen.ink,backgroundColor:chosen.tint}}>
    <svg viewBox="0 0 132 104" fill="none">
      <ellipse cx="66" cy="88" rx="48" ry="4.1" fill="currentColor" opacity=".12"/>
      <g stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.1">
        <path d="M13 22h9m-4.5-4.5v9M111 21h6m-3-3v6M7 68h6m-3-3v6" opacity=".48"/>
        <Draw/>
      </g>
    </svg>
  </div>
}
