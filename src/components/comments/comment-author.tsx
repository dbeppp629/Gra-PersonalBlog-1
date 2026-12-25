"use client";
import Link from "next/link";
import {useEffect,useLayoutEffect,useRef,useState,type ReactNode} from "react";

type Profile={id:string;nickname:string;email:string;confirmed:boolean;blocked:boolean;articles:number;shares:number;latest:string};

export function CommentAuthor({id,children}:{id:string;children:ReactNode}){
  const [hover,setHover]=useState(false);
  const [locked,setLocked]=useState(false);
  const [profile,setProfile]=useState<Profile|null>();
  const [failed,setFailed]=useState(false);
  const box=useRef<HTMLDivElement>(null);
  const card=useRef<HTMLDivElement>(null);
  const leave=useRef<number|undefined>(undefined);
  const open=hover||locked;
  function enter(){
    window.clearTimeout(leave.current);
    setHover(true);
  }
  function exit(){
    leave.current=window.setTimeout(()=>setHover(false),160);
  }
  useLayoutEffect(()=>{
    const panel=card.current;
    const anchor=box.current;
    if(!open||!panel||!anchor)return;
    panel.showPopover();
    function position(){
      if(!panel||!anchor)return;
      const rect=anchor.getBoundingClientRect();
      const height=panel.offsetHeight;
      const top=rect.top>height+72
        ?rect.top-height-8:rect.bottom+8;
      panel.style.top=Math.max(10,Math.min(top,window.innerHeight-height-10))+"px";
      panel.style.left=Math.max(10,Math.min(rect.left,window.innerWidth-panel.offsetWidth-10))+"px";
    }
    position();
    const observer=new ResizeObserver(position);
    observer.observe(panel);
    window.addEventListener("resize",position);
    window.addEventListener("scroll",position,true);
    return ()=>{
      observer.disconnect();
      window.clearTimeout(leave.current);
      window.removeEventListener("resize",position);
      window.removeEventListener("scroll",position,true);
      if(panel.matches(":popover-open"))panel.hidePopover();
    };
  },[open]);
  useEffect(()=>{
    if(!open)return;
    const controller=new AbortController();
    const timer=setTimeout(async()=>{
      try{
        const res=await fetch("/api/comments/manage?profile="+encodeURIComponent(id),{cache:"no-store",signal:controller.signal});
        if(!res.ok)throw Error();
        const data=await res.json();
        if(!controller.signal.aborted){setFailed(false);setProfile(data.profile);}
      }catch{if(!controller.signal.aborted)setFailed(true);}
    },100);
    function outside(event:Event){
      if(!box.current?.contains(event.target as Node)){window.clearTimeout(leave.current);setLocked(false);setHover(false);}
    }
    document.addEventListener("pointerdown",outside);
    return ()=>{clearTimeout(timer);controller.abort();document.removeEventListener("pointerdown",outside);};
  },[open,id]);
  return <div ref={box} className="comment-person"
    onPointerEnter={e=>{if(e.pointerType==="mouse")enter();}} onPointerLeave={e=>{if(e.pointerType==="mouse")exit();}}
    onBlur={e=>{if(!e.currentTarget.contains(e.relatedTarget))setLocked(false);}}
    onKeyDown={e=>{if(e.key==="Escape"){e.preventDefault();setLocked(false);setHover(false);}}}>
    <button type="button" aria-expanded={open} className="flex gap-3 items-center text-left hover:text-primary"
      onClick={()=>{if(locked)setHover(false);setLocked(!locked);}}>{children}</button>
    {open&&<div ref={card} popover="manual" className="visitor-note" role="status">
      {failed?"无法读取访客资料，请重新打开":profile===undefined?"正在读取…":!profile?"暂无关联访客档案":<>
        <div className="visitor-title"><strong>{profile.nickname}</strong><span>{profile.confirmed?"已认领":"本机身份"}{profile.blocked?" · 禁言中":""}</span></div>
        <p>{profile.email}</p>
        <div className="visitor-totals"><span>文章留言 <b>{profile.articles}</b></span><span>分享留言 <b>{profile.shares}</b></span></div>
        {profile.latest&&<p>最近留言 {new Date(profile.latest).toLocaleDateString("zh-CN")}</p>}
        <Link className="text-accent font-bold" href={"/studio/readers?days=0&focus="+encodeURIComponent(profile.id)+"#reader-"+profile.id}>查看访客档案 ↗</Link>
      </>}
    </div>}
  </div>;
}
