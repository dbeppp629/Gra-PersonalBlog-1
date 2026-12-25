"use client";
import { GroupInput } from "./share-groups";
import type {Share,ShareAttributes,ShareKind} from "@/lib/server/shares";

export function WorkStatus({film,value,onChange}:{film:boolean;value:ShareAttributes;onChange:(next:ShareAttributes)=>void}) {
  const statuses=film?["想看","在看","看过"]:["想玩","在玩","通关","搁置"];
  return <div className="work-switches">
    <div className="work-status">{statuses.map(status=><button type="button" key={status} aria-pressed={status===value.status} onClick={()=>onChange({...value,status:status===value.status?"":status})}>{status}</button>)}</div>
    <label className="inline-flex items-center gap-2"><input type="checkbox" className="size-4 accent-[var(--color-primary)]" checked={!!value.spoiler} onChange={e=>onChange({...value,spoiler:e.target.checked})}/> 折叠剧透</label>
  </div>;
}

export function ShareFields({kind,value,onChange,shares}:{shares:Share[];kind:ShareKind;value:ShareAttributes;onChange:(next:ShareAttributes)=>void}){
  const update=(part:ShareAttributes)=>onChange({...value,...part});
  const film=kind==="movie";
  const number=(text:string)=>text===""?undefined:Number(text);
  if(kind==="music"||kind==="link")return (
    <GroupInput shares={shares} kind={kind} value={value.category??""} onChange={category=>update({category})}/>
  );
  if(!film&&kind!=="game")return null;
  return <>
    {film?<label>影视类型<select className="share-input" aria-label="影视类型" value={value.category??""} onChange={e=>update({category:e.target.value})}>
      <option value="">未选择</option>{["电影","剧集","动画","纪录片","其他"].map(c=><option key={c}>{c}</option>)}
    </select></label>:<GroupInput shares={shares} kind="game" value={value.platform??""} onChange={platform=>update({platform})}/>}
    <label>年份<input aria-label="年份" placeholder="如 2026" className="share-input" inputMode="numeric" maxLength={4} value={value.year??""} onChange={e=>update({year:e.target.value.replace(/\D/g,"")})}/></label>
    <label>评分<input type="number" aria-label="评分" placeholder="1–10" className="share-input" min="1" max="10" step=".5" value={value.score??""} onChange={e=>update({score:number(e.target.value)})}/></label>
    {!film&&<label>游玩时长<input type="number" aria-label="游玩小时" placeholder="小时" className="share-input" min="0" max="99999" step=".1" value={value.hours??""} onChange={e=>update({hours:number(e.target.value)})}/></label>}
  </>;
}
