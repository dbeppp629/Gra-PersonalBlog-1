"use client";
import { Bookmark, X } from "lucide-react";
import { useState, useSyncExternalStore } from "react";
import {ConfirmDialog} from "@/components/ui/confirm-dialog";
import Link from "next/link";

type Item = {href:string; title:string};
const key = "moon.bookmarks.v1";
function read(){
  try { return localStorage.getItem(key) || "[]"; } catch { return "[]"; }
}
function subscribe(update:()=>void){
  window.addEventListener("storage",update);
  window.addEventListener(key,update);
  return ()=>{window.removeEventListener("storage",update); window.removeEventListener(key,update)};
}
function useFavorites(){
  const [error,setError]=useState("");
  const value=useSyncExternalStore(subscribe,read,()=>"[]");
  let items:Item[]=[];
  try {
    items=JSON.parse(value).filter((x:Item)=>typeof x?.title==="string" && typeof x.href==="string" && /^\/(articles\/|about\?share=)/.test(x.href));
  } catch { /* 存储损坏时允许重新收藏 */ }
  function save(next:Item[]){
    try {setError("");localStorage.setItem(key,JSON.stringify(next)); window.dispatchEvent(new Event(key)); return true;}
    catch {setError("浏览器无法保存本地收藏，请检查存储权限。");return false}
  }
  return {items,save,error};
}
export function Favorite({href,title}:Item){
  const {items,save,error}=useFavorites();
  const active=items.some(item=>item.href===href);
  return <>
  <button type="button" className="reaction-button bookmark-action" aria-label={active?"取消收藏":"收藏"} aria-pressed={active}
    onClick={event => {
      const saved = save(active ? items.filter(item => item.href !== href) : [{href,title}, ...items]);
      if (!saved || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
      const icon = event.currentTarget.querySelector("svg");
      icon?.animate([
        { translate:"0 0" }, { translate:active ? "0 -55%" : "0 -32%", offset:.35 },
        { translate:active ? "0 0" : "0 14%", offset:.74 }, { translate:"0 0" },
      ], { duration:340, easing:"ease-out" });
    }}>
    <Bookmark aria-hidden="true" size={20} fill={active?"currentColor":"none"}/>{active?"已收藏":"收藏"}
  </button>
  {error && <span className="text-sm text-danger" role="alert">{error}</span>}
  </>;
}
export function Favorites(){
  const {items,save,error}=useFavorites();
  const [clearing,setClearing]=useState(false);
  const [filter,setFilter]=useState("");
  const visible=items.filter(item=>item.href.startsWith(filter));
  return <>
    <button popoverTarget="my-favorites" className="header-icon favorites-trigger transition-colors" aria-label="我的收藏"><Bookmark /></button>
    <section popover="auto" id="my-favorites" className="fixed inset-auto top-20 right-[4vw] m-0 w-[min(92vw,26rem)] max-h-[70dvh] overflow-auto bg-paper text-ink p-6 shadow-xl">
      <div className="flex flex-wrap justify-between items-center mb-6 gap-3"><h2 className="font-display font-black text-3xl"><span className="marker-title">我的收藏</span></h2><Link className="font-bold" href="/guest" onClick={e=>e.currentTarget.closest("section")?.hidePopover()}>我的互动</Link></div>
      <div className="inbox-tabs flex flex-wrap gap-4 mb-5">{[["","全部"],["/articles/","文章"],["/about","分享"]].map(([k,v])=>
        <button key={k} className="font-bold px-2 aria-pressed:bg-accent aria-pressed:text-onyx" aria-pressed={filter===k} onClick={()=>setFilter(k)}>{v}</button>)}</div>
      {error && <p role="alert" className="text-danger">{error}</p>}
      {!visible.length && <p>{items.length ? "这个分类暂无收藏" : "本机暂无收藏"}</p>}
      {visible.map(item=><div key={item.href} className="favorite-entry flex gap-3 items-center py-3">
        <Link className="flex-1 line-clamp-2 font-bold" href={item.href} onClick={e=>e.currentTarget.closest("section")?.hidePopover()}>{item.title}</Link>
        <button aria-label={"移除 "+item.title} onClick={()=>save(items.filter(x=>x.href!==item.href))}><X size={18}/></button>
      </div>)}
      {!!items.length && <button className="favorites-clear" onClick={()=>setClearing(true)}>清空收藏</button>}
    </section>
    <ConfirmDialog open={clearing} title="清空本机所有收藏？" description="全部分类的收藏都会移除，无法恢复。" confirmText="清空收藏" onCancel={()=>setClearing(false)} onConfirm={()=>{setClearing(false);save([])}}/>
  </>
}
