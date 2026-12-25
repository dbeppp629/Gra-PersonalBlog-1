"use client";
import {useState} from "react";
import Link from "next/link";

export type Metric={kind:string;label:string;total:number;title:string};
const sections=[
  ["search","搜索词"],["source","访客来源"],["pv","页面分布"],["article","文章阅读"],["share","分享互动"]
];
const shareKinds=[["play","播放"],["link","外链"],["zoom","灯箱"],["share","讨论"],["video","打开视频"]];
export function Insights({data}:{data:Metric[]}){
  const [active,setActive]=useState("search");
  const [sort,setSort]=useState("");
  const [expanded,setExpanded]=useState(false);
  const collection=active==="share";
  const article=active==="article";
  const keys=collection?shareKinds:article?[["article","阅读"],["end","到达末段"]]:[[active,"次数"]];
  const groups=new Map<string,{title:string;values:Record<string,number>}>();
  for(const row of data){
    if(!keys.some(([key])=>key===row.kind))continue;
    const entry=groups.get(row.label)??{title:row.title,values:{}};
    entry.values[row.kind]=row.total;
    groups.set(row.label,entry);
  }
  const ranked=[...groups].map(([id,entry])=>({
    id,...entry,n:sort?entry.values[sort]??0:article?entry.values.article??0:Object.values(entry.values).reduce((total,v)=>total+v,0)
  })).sort((a,b)=>b.n-a.n);
  const max=ranked[0]?.n||1;
  return <section className="insights">
    <nav className="inbox-tabs" aria-label="统计明细">{sections.map(([key,title])=><button key={key} aria-pressed={active===key} onClick={()=>{
      setActive(key);setSort("");setExpanded(false)
    }}>{title}</button>)}</nav>
    {(collection||article)&&<select className="desk-sort mb-4" aria-label={article?"文章表现排序":"分享表现排序"} value={sort} onChange={e=>setSort(e.target.value)}>
      <option value="">{article?"按阅读排序":"按互动总数排序"}</option>
      {keys.filter(([key])=>key!=="article").map(([key,name])=><option key={key} value={key}>按{name}排序</option>)}
    </select>}
    {!ranked.length&&<p>这段时间没有记录</p>}
    <ol>{ranked.slice(0,expanded?undefined:6).map(row=><li key={row.id}>
      <i style={{transform:"scaleX("+row.n/max+")"}}/>
      <div className="min-w-0">{(article||collection)&&row.title?
        <Link href={collection?"/studio/ranking?type=share#"+encodeURIComponent(row.id):"/studio/ranking#"+encodeURIComponent(row.id)}>{row.title}</Link>:
        <b>{article||collection?"内容已移除":row.id}</b>}
        {keys.length>1&&<span>{keys.map(([key,name])=>name+" "+(row.values[key]??0)).join("　")}</span>}
      </div>
      <strong>{row.n}</strong>
    </li>)}</ol>
    {ranked.length>6&&<button className="mt-4 font-bold" onClick={()=>setExpanded(!expanded)}>{expanded?"收起":"全部 "+ranked.length}</button>}
  </section>
}
