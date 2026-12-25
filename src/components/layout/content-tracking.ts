import {useEffect, type RefObject} from "react";

export function activity(data:Record<string,string>){
  try {
    const key=localStorage.getItem("moon.activity")||crypto.randomUUID();
    localStorage.setItem("moon.activity",key);
    const body=JSON.stringify({...data,key});
    if(data.type==="sample" && navigator.sendBeacon?.("/api/activity",body))return;
    void fetch("/api/activity",{method:"POST",body,keepalive:true}).catch(()=>{});
  } catch { /* 禁用存储时跳过 */ }
}

// Retry the last snapshot after a document navigation. Server upserts are idempotent.
const pendingKey="moon.pendingMetrics";
export function retrySamples(){
  try{
    const saved=sessionStorage.getItem(pendingKey);
    if(!saved)return;
    sessionStorage.removeItem(pendingKey);
    const {time,rows}=JSON.parse(saved);
    if(Date.now()-time<300000 && Array.isArray(rows))rows.forEach(row=>activity({...row,type:"sample"}));
  }catch{ /* Storage is optional. */ }
}

function sample(topic:string,mode:string){
  const session=crypto.randomUUID?.();
  let elapsed=0, start:number|undefined, last=-1;
  const send=(event="",force=false)=>{
    if(!session||(!event && start===undefined && last<0))return;
    const seconds=Math.min(21600,Math.floor((elapsed+(start===undefined?0:performance.now()-start))/1000));
    if(!event && last>=0 && (seconds===last||(!force&&seconds-last<15)))return;
    last=seconds;
    activity({type:"sample",session,topic,mode,event,seconds:String(seconds)});
  };
  const resume=()=>{start??=performance.now();send()};
  const pause=()=>{
    if(start===undefined)return;
    elapsed+=performance.now()-start;
    start=undefined;
    send("",true);
  };
  function leave(){
    pause();
    if(!session||last<0)return;
    try{
      const saved=JSON.parse(sessionStorage.getItem(pendingKey)||"null");
      const rows=Date.now()-saved?.time<300000?saved.rows:[];
      rows.push({session,topic,mode,seconds:String(last)});
      sessionStorage.setItem(pendingKey,JSON.stringify({time:Date.now(),rows:rows.slice(-16)}));
    }catch{ /* No retry if storage is unavailable. */ }
  }
  return {send,resume,pause,leave};
}

const active=new Map<string,ReturnType<typeof sample>>();
export function contentAction(topic:string,event:"like"|"comment"|"open"|"finish"){
  active.get(topic)?.send(event);
  if(event==="like"||event==="comment")activity({type:"interaction"});
}

export function useExposure(path:string, cards?:RefObject<HTMLUListElement|null>){
  useEffect(()=>{
    if(!cards&&!path.startsWith("/articles/"))return;
    const sessions=new Map<string,ReturnType<typeof sample>>();
    const visible=new Set<string>();
    function update(topic:string){
      let entry=sessions.get(topic);
      if(!entry){
        entry=sample(topic,cards?"card":"page");
        sessions.set(topic,entry);
        active.set(topic,entry);
      }
      if(!document.hidden && visible.has(topic))entry.resume();
      else entry.pause();
    }
    const observer=cards?new IntersectionObserver(entries=>{
      for(const e of entries){
        const topic="share:"+e.target.id.slice(6);
        if(e.isIntersecting && (e.intersectionRatio>=.35||e.intersectionRect.height>=innerHeight*.65))visible.add(topic);
        else visible.delete(topic);
        update(topic);
      }
    },{threshold:[0,.1,.2,.35,.5,.75,1]}):null;
    cards?.current?.querySelectorAll(".share-card").forEach(el=>observer?.observe(el));
    if(!cards)visible.add(decodeURIComponent(path.slice(10)));
    const refresh=()=>visible.forEach(update);
    const stop=()=>sessions.forEach(s=>s.pause());
    const leave=()=>visible.forEach(id=>sessions.get(id)?.leave());
    const ready=setTimeout(refresh,0);
    const early=setTimeout(()=>visible.forEach(id=>sessions.get(id)?.send("",true)),5500);
    const timer=setInterval(()=>visible.forEach(id=>sessions.get(id)?.send()),15000);
    document.addEventListener("visibilitychange",refresh);
    window.addEventListener("pagehide",leave);
    window.addEventListener("pageshow",refresh);
    return ()=>{
      clearTimeout(ready);clearTimeout(early);clearInterval(timer);observer?.disconnect();stop();
      sessions.forEach((entry,id)=>{if(active.get(id)===entry)active.delete(id)});
      document.removeEventListener("visibilitychange",refresh);
      window.removeEventListener("pagehide",leave);
      window.removeEventListener("pageshow",refresh);
    };
  },[path,cards]);
}

export function usePlayback(ref:RefObject<HTMLMediaElement|null>,id?:string){
  useEffect(()=>{
    const el=ref.current;
    if(!el||!id)return;
    let entry=sample("share:"+id,"media");
    const play=()=>entry.resume();
    const pause=()=>entry.pause();
    const leave=()=>entry.leave();
    const progress=()=>{if(!el.paused)entry.send()};
    const end=()=>{
      pause();
      let coverage=0;
      for(let i=0;i<el.played.length;i++)coverage+=el.played.end(i)-el.played.start(i);
      if(el.duration>0 && coverage>=el.duration*.95)entry.send("finish");
      entry=sample("share:"+id,"media");
    };
    const events={playing:play,pause,waiting:pause,seeking:pause,emptied:pause,ended:end,timeupdate:progress};
    for(const [name,fn] of Object.entries(events))el.addEventListener(name,fn);
    if(!el.paused&&el.readyState>=3)play();
    window.addEventListener("pagehide",leave);
    return ()=>{
      pause();
      for(const [name,fn] of Object.entries(events))el.removeEventListener(name,fn);
      window.removeEventListener("pagehide",leave);
    };
  },[ref,id]);
}
