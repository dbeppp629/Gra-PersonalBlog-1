"use client";
import { contentAction } from "../layout/content-tracking";

import { useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { MastheadMoon } from "@/components/layout/masthead-moon";
import { TranslatedText } from "@/lib/i18n";
import { ChangingCount } from "@/components/motion/feedback";
import { ArrowDownUp, Heart, MessageSquare } from "lucide-react";
import { activity } from "../layout/activity";
import { Favorite } from "../layout/favorites";
import { categories, categoryOf, type Category } from "./media-cover";
import { searchSite } from "@/lib/server/site-search";
import { Search, X } from "lucide-react";
import { Lightbox } from "@/components/media/lightbox";
import type { Share, ShareStats } from "@/lib/server/shares";
import "./about-board.css";
import "./shelves.css";
import { AboutPlayer,usePlayer } from "./player";
import { CollectionViewer } from "./collection-viewer";
import { ShareDiscussion } from "./share-discussion";

// 卡片按各类的第 1 条、第 2 条……交错排列，每条分享只出现一次。
function mixedCards(groups: Record<Category, Share[]>) {
  const columns = [groups.image, groups.music, groups.video, groups.link,groups.text,groups.movie,groups.game];
  const cards: Share[] = [];
  for (let i = 0; columns.some(column => i < column.length); i++) {
    for (const column of columns) if (column[i]) cards.push(column[i]);
  }
  return cards;
}

export function AboutBoard({ inbox, intro, shares, initialStats, initialShare }: {
  inbox?:string;
  intro: string;
  shares: Share[];
  initialStats: Record<string, ShareStats>;
  initialShare?: string;
}) {
  const [stats, setStats] = useState(initialStats);
  const target=shares.find(s=>s.id===initialShare);
  const [discussion, setDiscussion] = useState<Share>();
  useEffect(()=>{
    if(!target)return;
    const openReply=()=>{
      if(location.hash.startsWith("#comment-"))setDiscussion(target);
    };
    const timer=setTimeout(openReply,0);
    window.addEventListener("hashchange",openReply);
    const card=document.getElementById("share-"+initialShare);
    card?.scrollIntoView({block:"center",behavior:"instant"});
    if(card && !matchMedia("(prefers-reduced-motion: reduce)").matches)
      card.animate([{opacity:.45,translate:"0 12px"},{opacity:1,translate:"0 0"}],{duration:400});
    return ()=>{clearTimeout(timer);window.removeEventListener("hashchange",openReply)};
  },[initialShare,target]);
  const [pending, setPending] = useState("");
  const [likeError, setLikeError] = useState("");
  const toggleLike = async (id: string) => {
    if (pending) return;
    setPending(id);
    setLikeError("");
    try {
      const res = await fetch("/api/shares/like", {
        method: "PUT", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id, liked: !stats[id].liked }),
      });
      if (!res.ok) throw new Error();
      const { likes, liked } = await res.json();
      if(liked)contentAction("share:"+id,"like");
      setStats(prev => ({ ...prev, [id]: { ...prev[id], likes, liked } }));
    } catch {
      setLikeError(id);
    } finally {
      setPending("");
    }
  };
  const actions = (share: Share) => {
    const { id } = share;
    const { likes, liked, comments } = stats[id];
    return (
      <div className="share-actions" role="group" aria-label="分享互动">
        <button type="button" className="reaction-button like-action" disabled={!!pending} aria-busy={pending===id}
          aria-pressed={liked} data-long={likes>=100||undefined} aria-label={`${liked?"取消点赞":"点赞"}，已有 ${likes} 个赞`} onClick={() => toggleLike(id)}>
          <Heart size={20} aria-hidden="true" fill={liked ? "currentColor" : "none"} /><span>点赞</span><ChangingCount value={likes}/>
        </button>
        <Favorite href={"/about?share="+encodeURIComponent(share.id)} title={share.title||share.text}/>
        <button type="button" className="reaction-button discuss-action" data-long={comments>=100||undefined} aria-label={"评论 "+comments} aria-haspopup="dialog" onClick={() => {activity({type:"share",id:share.id});setDiscussion(share)}}>
          <MessageSquare size={20} aria-hidden="true"/><span>评论</span><ChangingCount value={comments}/>
        </button>
        {likeError === id && <span role="status" className="text-sm">点赞失败，请重试</span>}
      </div>
    );
  };
  const groups: Record<Category, Share[]> = { text:[],movie:[],game:[],image: [], video: [], music: [], link: [] };
  for (const share of shares) groups[categoryOf(share)].push(share);
  const { image: images, music: songs } = groups;
  const photos=images.flatMap(i=>[i.url,...(i.gallery??[])].map(url=>({url,caption:i.text,id:i.id})));
  const tracks = songs.filter((s) => /^\d+$/.test(s.url));

  const photoOrigin = useRef<HTMLButtonElement | null>(null);
  const [lightbox,setLightbox]=useState<number|null>(null);
  const [filmId,setFilmId]=useState("");
  const player=usePlayer();
  const {playing}=player;
  const track=player.track??tracks[0];
  function toggleFilm(id:string){
    player.audioRef.current?.pause();
    if(filmId!==id){contentAction("share:"+id,"open");activity({type:"video",id})}
    setFilmId(filmId===id?"":id);
  }
  function play(id:string){
    setFilmId("");
    player.play(id,term||filter==="music"?order:tracks);
  }

  const [filter, setFilter] = useState<Category | "all">(()=>target?.shelfOnly?categoryOf(target):"all");
  const [layout, setLayout] = useState<"magazine" | "timeline">("magazine");
  const [oldestFirst, setOldestFirst] = useState(false);
  const view = filter === "all" ? layout : undefined;
  // listShares 已按发布时间倒序返回，杂志版才交错排列。
  const timeline = shares.filter(s=>!s.shelfOnly);
  const selection = filter !== "all" ? groups[filter] : layout === "magazine"
    ? mixedCards(groups).filter(s=>!s.shelfOnly) : oldestFirst ? [...timeline].reverse() : timeline;
  const visible=view==="timeline"?selection:selection.slice().sort((a,b)=>Number(!!b.attributes?.pinned)-Number(!!a.attributes?.pinned));
  const [section,setSection]=useState("");
  const labels=(row:Share)=>[row.attributes?.category,row.attributes?.platform,row.attributes?.status].filter((x):x is string=>!!x);
  const sections=filter==="all"?[]:[...new Set(visible.flatMap(labels))];
  const [query, setQuery] = useState("");
  const [searchOpen,setSearchOpen] = useState(false);
  const term=query.trim();
  useEffect(()=>{
    if(!term)return;
    const timer=setTimeout(()=>activity({type:"search",term}),1100);
    return ()=>clearTimeout(timer);
  },[term]);
  function closeSearch(){
    setQuery("");
    setSearchOpen(false);
    navigation.current?.querySelector<HTMLButtonElement>(".about-search-toggle")?.focus();
  }
  const byId=new Map(shares.map(item=>[item.id,item]));
  const items = term ? searchSite([],shares,term).shares.map(hit=>byId.get(hit.id)!)
    : visible.filter(s=>!section || labels(s).includes(section));
  const order=items.filter(s=>s.kind==="music" && /^\d+$/.test(s.url));
  const showTimeline = view === "timeline" && !term;
  const navigation = useRef<HTMLDivElement>(null);
  const changeView = (category: typeof filter, next = layout, reverse = oldestFirst) => {
    if (!term && category === filter && next === layout && reverse === oldestFirst) return;
    const update = () => {
      setFilmId("");
      setSearchOpen(false);
      setQuery("");
      setSection("");
      setFilter(category);
      setLayout(next);
      setOldestFirst(reverse);
    };
    const nav = navigation.current;
    if (nav && nav.getBoundingClientRect().top < 68) {
      nav.scrollIntoView({ block: "start", behavior: "instant" });
    }
    if (!document.startViewTransition || matchMedia("(prefers-reduced-motion: reduce)").matches) {
      update();
      return;
    }
    const root = document.documentElement;
    const moveLetters = filter !== category && !root.hasAttribute("data-turn");
    if (moveLetters) root.setAttribute("data-shelf-turn", category);
    const transition = document.startViewTransition(() => flushSync(update));
    transition.ready.catch(() => {});
    if (moveLetters) void transition.finished.then(() => {
      if (root.dataset.shelfTurn === category) delete root.dataset.shelfTurn;
    });
  };
  const heading = { all:"ABOUT", music:"MUSIC", link:"LINKS", movie:"FILM", game:"GAMES", image:"PHOTO", video:"VIDEO", text:"NOTES" }[filter];
  return (
    <div className="about-board">
      <header className="about-masthead">
        <div className="about-profile">
          <h1 className="sr-only">关于我</h1>
          <div className="masthead-title about-name" translate="no" key={filter}>
            {Array.from(heading).map((letter, i) => filter === "all" && i === 2
              ? <MastheadMoon key={i} />
              : <span key={i} className={filter === "all" ? "about-letter" : "shelf-heading"}>{letter}</span>)}
          </div>
          <p><TranslatedText text={intro} /></p>
        </div>
        <AboutPlayer tracks={filter==="music"&&order.length?order:tracks} onStart={()=>setFilmId("")}/>
      </header>

      <div className="min-w-0">
        {/* 类型筛选 */}
        <div className="about-nav" ref={navigation}>
          <nav aria-label="分享分类" className="about-filter">
            <button onClick={() => changeView("all", showTimeline ? "magazine" : "timeline")} aria-pressed={showTimeline}>时间线</button>
            {(["music","link","movie","game"] as Category[]).map(key => {
              const { label } = categories[key];
              return <button key={key} onClick={() => changeView(filter === key && !term ? "all" : key, "magazine")} aria-pressed={!term && filter === key}>
                {label}
              </button>;
            })}
          </nav>
          <div className="flex items-center gap-3 flex-wrap">
          <button className="about-search-toggle" aria-label="搜索关于我" aria-expanded={searchOpen}
            onClick={()=>searchOpen?closeSearch():setSearchOpen(true)}><Search size={20}/>搜索</button>
          {showTimeline && (
            <button className="timeline-order" onClick={() => changeView("all", "timeline", !oldestFirst)}>
              <ArrowDownUp size={16} />{oldestFirst ? "最早优先" : "最新优先"}
            </button>
          )}
          </div>
          {searchOpen&&<div className="about-search">
            <input autoFocus type="search" aria-label="搜索全部分享" maxLength={80} placeholder="搜索音乐、影视、游戏、网络集…" value={query}
              onChange={e=>setQuery(e.target.value)} onKeyDown={e=>{if(e.key==="Escape"){e.preventDefault();closeSearch()}}}/>
            <button aria-label="关闭搜索" onClick={closeSearch}><X size={20}/></button>
          </div>}
        </div>

        {initialShare&&!target&&<p role="status" className="my-6 font-bold">这条分享暂时不可用。</p>}
        <div key={filter} className="about-content" data-filter={term?"all":filter} data-view={term?"magazine":view}>
          {!term&&sections.length>0&&<div className="shelf-sections">
            {["",...sections].map(name=><button key={name} aria-pressed={name===section} onClick={()=>setSection(name)}>{name||"全部"}</button>)}
          </div>}

          {items.length ? (
            <CollectionViewer items={items} actions={actions} view={term?"magazine":view}
              trackId={player.track?.id} playingId={playing ? track?.id : undefined} play={play} filmId={filmId} toggleFilm={toggleFilm}
              zoom={(item,index,origin) => {photoOrigin.current=origin;contentAction("share:"+item.id,"open");activity({type:"zoom",id:item.id});setLightbox(photos.findIndex(p=>p.id===item.id)+index)}} />
          ) : (
            <p role="status" className="py-10 text-2xl font-black opacity-60">
              {term || section ? "没有找到相关内容" : shares.length ? "这一类还没有分享。" : "还没有分享，博主正在酝酿。"}
            </p>
          )}
        </div>
      </div>

      {discussion && (
        <ShareDiscussion inbox={inbox} share={discussion} close={() => {
          if(location.hash.startsWith("#comment-"))history.replaceState(history.state,"",location.pathname+location.search);
          setDiscussion(undefined);
        }}
          onCountChange={comments => setStats(prev => prev[discussion.id].comments === comments ? prev : ({
            ...prev, [discussion.id]: { ...prev[discussion.id], comments },
          }))} />
      )}
      {lightbox !== null && lightbox >= 0 && (
        <Lightbox
          origin={photoOrigin}
          photos={photos}
          index={lightbox}
          onIndex={setLightbox}
          onClose={() => setLightbox(null)}
        />
      )}
    </div>
  );
}
