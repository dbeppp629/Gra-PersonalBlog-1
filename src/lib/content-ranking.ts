import type { ContentStats } from "./server/content-stats";

export const articleOptions = [["heat","综合热度"],["reads","有效阅读"],["views","浏览"],["engagement","互动率"],["completion","阅读完成率"],["dwell","平均停留"]] as const;
export const shareOptions = [["heat","综合热度"],["views","曝光"],["engagement","互动率"],["dwell","平均停留"],["plays","播放次数"],["playRate","完播率"],["playTime","平均播放时长"]] as const;
export type SortKey = (typeof articleOptions | typeof shareOptions)[number][0];
type Item = {kind:string;s:ContentStats};

export function heat(s:ContentStats){
  if(!s.views && !s.plays)return null;
  const actions=s.reads+s.opens+s.plays;
  const finished=s.ends+s.completed;
  return s.views+2*actions+3*finished+3*s.likes+5*s.comments+Math.floor(s.attention/30);
}

export function valueFor(item:Item,key:SortKey){
  if(key==="heat")return heat(item.s);
  if(key==="plays" && !["music","video"].includes(item.kind))return null;
  return item.s[key];
}
export function rankContent<T extends Item>(items:T[],key:SortKey){
  return [...items].sort((a,b)=>((valueFor(b,key)??-1)-(valueFor(a,key)??-1))||b.s.views-a.s.views);
}
export function displayMetric(n:number|null,key:SortKey){
  if(n===null)return "—";
  if(key==="heat")return n.toLocaleString("zh-CN")+" 分";
  if(key==="dwell"||key==="playTime")return Math.round(n)+" 秒";
  if(key==="engagement"||key==="completion"||key==="playRate")return Number(n.toFixed(1))+"%";
  return n.toLocaleString("zh-CN");
}
