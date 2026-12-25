"use client";

import { useRowMotion } from "@/components/motion/feedback";
import { contentAction, useExposure } from "../layout/content-tracking";
import { activity } from "../layout/activity";
import Image from "next/image";
import { Fragment, useEffect, useRef, useState } from "react";
import { Maximize2, Pause, Play } from "lucide-react";
import { parseKugouUrl } from "@/lib/media-links";
import type { Share } from "@/lib/server/shares";
import { categoryOf, FilmFrame, hostname } from "./media-cover";

type Props = {
  view?: "magazine" | "timeline";
  items: Share[];
  trackId?: string;
  playingId?: string;
  filmId: string;
  play: (id: string) => void;
  toggleFilm: (id: string) => void;
  zoom: (share: Share,index:number,origin:HTMLButtonElement) => void;
  actions: (share: Share) => React.ReactNode;
};

function CardMedia({ item, first, expanded, playingId, filmId, play, toggleFilm, zoom }: Pick<Props,
  "playingId" | "filmId" | "play" | "toggleFilm" | "zoom"> & { item: Share; first: boolean; expanded: boolean }) {
  const [slide,setSlide]=useState(0);
  const fields=item.attributes??{};
  const urls=[item.url,...(item.gallery??[])];
  if (item.kind === "image") return (
    <button className="share-photo" aria-haspopup="dialog" aria-label={"放大图片 " + item.text} onClick={event => zoom(item,slide,event.currentTarget)}
      onPointerMove={e=>{
        if(urls.length===1 || e.pointerType!=="mouse")return;
        const rect=e.currentTarget.getBoundingClientRect();
        setSlide(Math.min(urls.length-1,Math.floor(Math.max(0,(e.clientX-rect.left)/rect.width)*urls.length)));
      }} onPointerLeave={()=>setSlide(0)}>
      {urls.length > 1 && urls.slice(1,3).map((src,i) => (
        <span className="photo-print" key={i} aria-hidden="true">
          <Image fill src={src} alt="" sizes="360px" />
        </span>
      ))}
      <Image key={slide} fill src={urls[slide]} alt={item.text} loading={first ? "eager" : "lazy"}
        sizes={first ? "(max-width: 1280px) 100vw, 1248px" : "(max-width: 704px) 100vw, (max-width: 1280px) 50vw, 610px"} />
      {!!item.gallery?.length && <span className="absolute bottom-4 left-4 bg-onyx px-3 py-1 text-accent font-bold">{slide+1} / {urls.length}</span>}
      <span className="photo-expand" aria-hidden="true"><Maximize2 size={18} /></span>
    </button>
  );
  if (item.kind === "video" || item.kind === "embed") {
    return <FilmFrame item={item} showing={filmId === item.id} toggle={() => toggleFilm(item.id)} />;
  }
  if (item.kind==="text") return null;
  if (item.kind === "movie" || item.kind === "game") {
    const review = item.text ? "review-" + item.id : undefined;
    const frames = item.kind === "movie" ? urls.filter(Boolean) : [item.url];
    return <div className="shelf-poster"
      onPointerMove={event => {
        if (frames.length < 2 || event.pointerType !== "mouse") return;
        const box = event.currentTarget.getBoundingClientRect();
        setSlide(Math.max(0, Math.min(frames.length - 1, Math.floor((event.clientX - box.left) / box.width * frames.length))));
      }}
      onPointerLeave={() => setSlide(0)}>
      {fields.score && <b className="review-score">{fields.score.toFixed(1)}</b>}
      {frames[slide] && <Image key={slide} fill unoptimized src={frames[slide]} alt="" />}
      <strong>{item.title}</strong>
      <span>{[fields.category,fields.platform,fields.year,fields.status,fields.hours!=null?fields.hours+" h":"",item.detail].filter(Boolean).join(" · ")}</span>
      {review && <button type="button" className="poster-toggle" aria-controls={review}
        aria-expanded={expanded} aria-label={(expanded ? "收起" : "展开") + item.title + (fields.spoiler ? "剧透" : "短评")}
        onClick={() => {
          const details = document.getElementById(review) as HTMLDetailsElement | null;
          if (details) details.open = !details.open;
        }} />}
    </div>;
  }
  const music = item.kind === "music";
  const external = music ? parseKugouUrl(item.url) : item.url;
  const [title, ...artist] = music ? item.title.split(" · ") : [item.title];
  const active = item.id === playingId;
  const content = <>
    <span aria-hidden="true" className="sleeve">{fields.cover?<Image fill unoptimized src={fields.cover} alt=""/>:<b>{(title||hostname(item.url)).slice(0,1).toUpperCase()}</b>}</span>
    <span className="share-info">
      {fields.category&&<em>{fields.category}</em>}
      <strong>{title || hostname(item.url)}</strong>
      <span>
        {active && <span className="playing-bars" aria-hidden="true"><i /><i /><i /><i /></span>}
        {music ? artist.join(" · ") || (external ? "酷狗音乐" : "网易云音乐") : hostname(item.url)}
      </span>
    </span>
    {music && <span className="share-control">
      {active ? <Pause fill="currentColor" /> : <Play fill="currentColor" />}
    </span>}
  </>;
  return external ? (
    <a className="share-cover" href={external} onClick={()=>{contentAction("share:"+item.id,"open");activity({type:"link",id:item.id})}} target="_blank" rel="noopener noreferrer nofollow">{content}</a>
  ) : (
    <button className="share-cover" aria-label={(active ? "暂停 " : "播放 ") + item.title}
      aria-pressed={active} onClick={() => play(item.id)}>{content}</button>
  );
}

const dayFormat = new Intl.DateTimeFormat("zh-CN", {
  timeZone: "Asia/Shanghai", year: "numeric", month: "long", day: "numeric",
});
const clockFormat = new Intl.DateTimeFormat("zh-CN", {
  timeZone: "Asia/Shanghai", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
});

function TimelineIndex({items, days, jump}: {items: Share[]; days: string[]; jump: (index: number) => void}) {
  const nav = useRef<HTMLElement>(null);
  const touch = useRef(false);
  const [preview, setPreview] = useState<{index:number; y:number; tapped:boolean}>();
  function show(button: HTMLButtonElement, index: number, tapped = false) {
    const y = button.offsetTop + button.offsetHeight / 2 - nav.current!.scrollTop;
    setPreview({index, y, tapped});
  }
  function select(index: number) {
    setPreview(undefined);
    jump(index);
  }

  useEffect(() => {
    const rail = nav.current!;
    const ticks = Array.from(rail.querySelectorAll("i"));
    const reduced = matchMedia("(prefers-reduced-motion: reduce)");
    let frame = 0;
    let pointer: number | undefined;
    let centers: number[] = [];
    function measure() {
      const top = rail.getBoundingClientRect().top - rail.scrollTop;
      centers = ticks.map(tick => {
        const rect = tick.getBoundingClientRect();
        return rect.top + rect.height / 2 - top;
      });
      schedule();
    }
    function draw() {
      frame = 0;
      const y = pointer === undefined || reduced.matches
        ? undefined : pointer - rail.getBoundingClientRect().top + rail.scrollTop;
      const weights = centers.map(center => {
        if (y === undefined) return 0;
        const distance = Math.abs(center - y);
        return distance < 110 ? (1 + Math.cos(Math.PI * distance / 110)) / 2 : 0;
      });
      ticks.forEach((tick, i) => {
        const value = weights[i] ? weights[i].toFixed(4) : "";
        if (tick.style.getPropertyValue("--wave") !== value) tick.style.setProperty("--wave", value);
      });
    }
    function schedule() {
      if (!frame) frame = requestAnimationFrame(draw);
    }
    function move(e: PointerEvent) {
      if (e.pointerType === "touch") return;
      const button = (e.target as Element).closest("button");
      const rect = button?.getBoundingClientRect();
      pointer = rect ? e.clientY * .7 + (rect.top + rect.height / 2) * .3 : e.clientY;
      schedule();
    }
    function leave() { pointer = undefined; setPreview(prev => prev?.tapped ? prev : undefined); schedule(); }
    function dismiss(e: PointerEvent) {
      if (!rail.parentElement?.contains(e.target as Node)) setPreview(undefined);
    }
    const observer = new ResizeObserver(measure);
    observer.observe(rail);
    for (const child of rail.children) observer.observe(child);
    rail.addEventListener("pointermove", move);
    rail.addEventListener("pointerleave", leave);
    rail.addEventListener("scroll", schedule);
    document.addEventListener("pointerdown", dismiss);
    reduced.addEventListener("change", schedule);
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      rail.removeEventListener("pointermove", move);
      rail.removeEventListener("pointerleave", leave);
      rail.removeEventListener("scroll", schedule);
      document.removeEventListener("pointerdown", dismiss);
      reduced.removeEventListener("change", schedule);
    };
  }, [items]);

  const selected = preview && items[preview.index];
  return <div className="timeline-scale" onKeyDown={e=>{if(e.key==="Escape")setPreview(undefined)}}>
    <nav ref={nav} className="day-index" aria-label="按年月定位分享" onScroll={()=>setPreview(undefined)}>
      {items.map((item,index)=>{
        const [year, month] = days[index].split(/[年月]/);
        const previous = days[index - 1] ?? "";
        return <Fragment key={item.id}>
          {!previous.startsWith(year + "年") && <h2>{year}</h2>}
          {!previous.startsWith(year + "年" + month + "月") && <h3>{month}月</h3>}
          <button type="button" aria-controls={"share-"+item.id}
            aria-label={days[index]+" "+clockFormat.format(new Date(item.createdAt))+" "+(item.title||item.text)}
            onPointerEnter={e=>{if(e.pointerType!=="touch")show(e.currentTarget,index)}}
            onPointerLeave={e=>{if(e.pointerType!=="touch" && !(e.relatedTarget instanceof Element && e.relatedTarget.closest(".day-index button")))setPreview(undefined)}}
            onFocus={e=>{if(e.currentTarget.matches(":focus-visible"))show(e.currentTarget,index)}}
            onBlur={()=>setPreview(prev=>prev?.tapped ? prev : undefined)}
            onPointerDown={e=>{touch.current=e.pointerType==="touch"}}
            onClick={e=>{
              if(touch.current && e.detail && !(preview?.tapped && preview.index===index))
                show(e.currentTarget,index,true);
              else select(index);
            }}>
            <i aria-hidden="true"/>
          </button>
        </Fragment>;
      })}
    </nav>
    {preview && selected && <button type="button" className="scale-preview" tabIndex={-1}
      data-tapped={preview.tapped || undefined} style={{top:"clamp(3.75rem, "+preview.y+"px, 100% - 3.75rem)"}}
      onClick={()=>select(preview.index)}>
      <time dateTime={selected.createdAt}>{days[preview.index]}　{clockFormat.format(new Date(selected.createdAt))}</time>
      <strong>{selected.title || selected.text}</strong>
    </button>}
  </div>;
}

function useTimeline(enabled: boolean, items: Share[]) {
  const list = useRef<HTMLUListElement>(null);
  useEffect(() => {
    if (!list.current || !enabled) return;
    const root = list.current;
    const stops = root.querySelectorAll<HTMLButtonElement>(".share-stop");
    const dates = root.parentElement!.querySelectorAll<HTMLButtonElement>(".day-index button");
    let current: HTMLButtonElement | undefined;
    let active: HTMLButtonElement | undefined;
    let frame = 0;
    // 只查找越过阅读线的最后一个节点，滚动时不重绘 React 列表。
    function update() {
      frame = 0;
      if (!stops.length) return;
      // 使用和定位相同的顶部留白，横屏下还需避开悬浮索引。
      const readingLine = parseFloat(getComputedStyle(stops[0]).scrollMarginTop) + 5;
      let low = 0, high = stops.length;
      while (low < high) {
        const mid = (low + high) >>> 1;
        if (stops[mid].getBoundingClientRect().top <= readingLine) low = mid + 1;
        else high = mid;
      }
      const atEnd = scrollY + innerHeight >= document.documentElement.scrollHeight - 2;
      const index = atEnd ? stops.length - 1 : Math.max(0, low - 1);
      const next = stops[index];
      const offset = next.getBoundingClientRect().top - root.getBoundingClientRect().top;
      root.style.setProperty("--cursor", `${Math.round(offset)}px`);
      if (next === active) return;
      active?.removeAttribute("aria-current");
      next.setAttribute("aria-current", "step");
      current?.removeAttribute("aria-current");
      current = dates[index];
      current.setAttribute("aria-current", "step");
      const nav = current.parentElement!;
      const top = current.offsetTop - nav.scrollTop;
      if (top < 0 || top + current.offsetHeight > nav.clientHeight) {
        nav.scrollTo({top: current.offsetTop - (nav.clientHeight - current.offsetHeight) / 2,
          behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth"});
      }
      active = next;
    }
    function schedule() {
      if (!frame) frame = requestAnimationFrame(update);
    }
    const observer = new ResizeObserver(schedule);
    observer.observe(root);
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", schedule);
    update();
    return () => {
      current?.removeAttribute("aria-current");
      observer.disconnect();
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
      cancelAnimationFrame(frame);
      active?.removeAttribute("aria-current");
      root.style.removeProperty("--cursor");
    };
  }, [enabled, items]);
  return list;
}

export function CollectionViewer({ items, actions, trackId, view, ...controls }: Props) {
  const [reviews,setReviews] = useState<Record<string,boolean>>({});
  const list = useTimeline(view === "timeline", items);
  const revision = view + items.map(item => item.id).join(",");
  useRowMotion(list, revision);
  useExposure(revision, list);
  const days = view === "timeline" ? items.map(item => dayFormat.format(new Date(item.createdAt))) : [];
  function jump(index: number) {
    const stop = list.current?.querySelectorAll<HTMLButtonElement>(".share-stop")[index];
    const card = stop?.closest<HTMLElement>(".share-card");
    if (card && !matchMedia("(prefers-reduced-motion: reduce)").matches) {
      card.dataset.arrived = "";
      card.addEventListener("animationend", () => delete card.dataset.arrived, { once:true });
    }
    stop?.scrollIntoView({
      block: "start", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth",
    });
  }
  const cards = (
    <ul ref={list} className="share-grid">
      {items.map((item, index) => {
        const kind = categoryOf(item);
        return (
          <li key={item.id} id={"share-"+item.id} data-kind={kind} data-current={item.id === trackId || undefined}
            className="share-card" data-pinned={view!=="timeline"&&item.attributes?.pinned||undefined}>
            {view === "timeline" && <>
              <button type="button" className="share-stop" data-day={days[index]}
                aria-label={`定位到第 ${index + 1} 条分享，${days[index]} ${clockFormat.format(new Date(item.createdAt))}`}
                onClick={() => jump(index)}>
                <time dateTime={item.createdAt}><span>{days[index].split("年")[1]}</span> {clockFormat.format(new Date(item.createdAt))}</time>
              </button>
            </>}
            <div className="share-body">
              <CardMedia expanded={!!reviews[item.id]} item={item} first={item === items[0]} {...controls} />
              <div className="share-caption">
                {view === "magazine" && <span className="share-number" aria-hidden="true">
                  {String(index + 1).padStart(2, "0")}
                </span>}
                {item.text && (item.attributes?.spoiler || kind === "movie" || kind === "game" ? (
                  <details className="spoiler" id={"review-" + item.id} open={!!reviews[item.id]}
                    onToggle={event => {
                      const open = event.currentTarget.open;
                      setReviews(prev => ({ ...prev, [item.id]: open }));
                      if (open) contentAction("share:" + item.id, "open");
                    }}>
                    <summary>{(reviews[item.id] ? "收起" : "展开") + (item.attributes?.spoiler ? "剧透" : "短评")}</summary>
                    <p>{item.text}</p>
                  </details>
                ) : <p>{item.text}</p>)}
                {actions(item)}
              </div>
            </div>
          </li>
        );
      })}
    </ul>
  );
  if (view !== "timeline") return cards;
  return (
    <div className="share-journal">
      <TimelineIndex key={items[0]?.id} items={items} days={days} jump={jump} />
      {cards}
    </div>
  );
}
