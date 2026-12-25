"use client";
import { useEffect } from "react";
import { usePathname, useSearchParams } from "next/navigation";

import {activity,contentAction,useExposure,retrySamples} from "./content-tracking";
export {activity,contentAction} from "./content-tracking";
export function Activity(){
  const path=usePathname();
  useExposure(path);
  const params=useSearchParams();
  const pageNumber=path==="/"||path.startsWith("/tags/") ? params.get("page")||"1" : "";
  useEffect(()=>{
    retrySamples();
    const page=path==="/about"?"about":path==="/guest"?"guest":path.startsWith("/tags/")?"tags":
      path==="/"?"home":path.startsWith("/articles/")?"article":"";
    if(!page)return;
    const slug=path.startsWith("/articles/")?decodeURIComponent(path.slice(10)):"";
    let sent=false, qualified=false, reached=false;
    let elapsed=0, reported=0, start:number|undefined;
    let observer:IntersectionObserver|undefined;
    function flush(){
      if(start!==undefined){
        const now=performance.now();
        elapsed+=now-start;
        start=now;
      }
      if(!slug || !qualified)return;
      const total=Math.min(1800,Math.floor(elapsed/1000));
      if(total<=reported)return;
      activity({type:"reading",seconds:String(total-reported),first:reported?"0":"1"});
      reported=total;
    }
    function pause(){
      flush();
      start=undefined;
    }
    function tick(){
      if(document.hidden){pause();return}
      if(!sent){
        sent=true;
        if(crypto.randomUUID)activity({type:"pv",view:crypto.randomUUID(),page});
      }
      start??=performance.now();
      if(slug && !observer && !reached){
        const end=document.querySelector("#article-content .article-content > :last-child");
        if(end){
          observer=new IntersectionObserver(entries=>{
            if(!document.hidden && !reached && entries.some(e=>e.isIntersecting)){
              reached=true;
              contentAction(slug,"finish");
              observer?.disconnect();
              if(qualified)activity({type:"end",slug});
            }
          });
          observer.observe(end);
        }
      }
      const visible=elapsed+performance.now()-start;
      if(!qualified && visible>=5000){
        qualified=true;
        activity({type:"visit",slug,page,source:document.referrer?new URL(document.referrer).origin:""});
        if(!slug)clearInterval(timer);
        if(reached)activity({type:"end",slug});
        flush();
      }else if(qualified && slug && reported<1800 && visible>=reported*1000+30000)flush();
    }
    const ready=window.setTimeout(tick,0);
    const timer=window.setInterval(tick,1000);
    document.addEventListener("visibilitychange",tick);
    window.addEventListener("pagehide",pause);
    return ()=>{
      pause();
      observer?.disconnect();
      clearTimeout(ready);
      clearInterval(timer);
      document.removeEventListener("visibilitychange",tick);
      window.removeEventListener("pagehide",pause);
    };
  },[path,pageNumber]);
  return null;
}
