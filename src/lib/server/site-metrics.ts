import { getDb } from "./db";
import { formatDayKey } from "@/lib/utils";

export function dayStart(days: number, today=new Date()) {
  if (!days) return "";
  const date=new Date(today);
  date.setDate(date.getDate()-days+1);
  return formatDayKey(date);
}

export function siteMetrics(days:number) {
  const db=getDb();
  const since=dayStart(days);
  const totals=db.prepare("SELECT kind,sum(n) n FROM activity WHERE day>=? AND kind IN ('pv','article','end','seconds','timed','search') GROUP BY kind").all(since);
  const count=(kind:string)=>Number(totals.find(row=>row.kind===kind)?.n??0);
  const audience=db.prepare("SELECT count(*) uv, count(CASE WHEN interactionDay>=? THEN 1 END) engaged, count(CASE WHEN returnDay>=? THEN 1 END) revisits FROM audience WHERE lastDay>=?").get(since,since,since)!;
  const uv=Number(audience.uv);
  const rate=(n:number,base:number)=>base ? Math.round(1000*n/base)/10+"%" : "—";
  const reads=count("article");
  const samples=count("timed");
  return {
    pv:count("pv"), uv, reads, searches:count("search"),
    average:samples ? Math.round(count("seconds")/samples)+" 秒" : "—",
    completion:rate(count("end"),reads),
    engagement:rate(Number(audience.engaged),uv),
    returning:rate(Number(audience.revisits),uv),
  };
}

export function pageTrend() {
  const today=new Date();
  const rows=getDb().prepare("SELECT day,sum(n) n FROM activity WHERE kind='pv' AND day>=? GROUP BY day").all(dayStart(30,today));
  const counts=new Map(rows.map(row=>[String(row.day),Number(row.n)]));
  return Array.from({length:30},(_,i)=>{
    const day=dayStart(30-i,today);
    return {label:day.slice(5),value:counts.get(day)??0};
  });
}

export function insights(days:number, content=false) {
  const db=getDb();
  const filter=content ? "('article','end','play','link','zoom','share','video')" : "('source','search','pv')";
  const rows=db.prepare("SELECT kind,label,sum(n) total FROM activity WHERE day>=? AND kind IN "+filter+" GROUP BY kind,label ORDER BY total DESC").all(dayStart(days));
  const titles=new Map<string,string>();
  if(content){
    for(const row of db.prepare("SELECT slug id,title FROM articles WHERE deletedAt IS NULL").all())
      titles.set("article:"+row.id,String(row.title));
    for(const row of db.prepare("SELECT id,coalesce(nullif(title,''),substr(text,1,30)) title FROM shares WHERE deletedAt IS NULL").all())
      titles.set("share:"+row.id,String(row.title));
  }
  return rows.map(row=>({
    kind:String(row.kind),label:String(row.label),total:Number(row.total),
    title:titles.get((row.kind==="article"||row.kind==="end"?"article:":"share:")+row.label)||""
  }));
}
