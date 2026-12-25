"use client";
import {createContext,useContext,useEffect,useId,useLayoutEffect,useRef,useState} from "react";
import {createPortal} from "react-dom";
import {flyIcon} from "../motion/feedback";
import {usePathname} from "next/navigation";
import {ChevronDown,Music2,Pause,Play,SkipBack,SkipForward,X} from "lucide-react";
import {usePlayback} from "../layout/content-tracking";
import {activity} from "../layout/activity";
import type {Share} from "@/lib/server/shares";
import "./player.css";

function fmtTime(s: number) {
  if (!Number.isFinite(s)) return "0:00";
  return `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
}

// 装饰性的刻度，着色部分对应实际播放进度。
const ticks = [4,7,12,9,6,14,17,10,6,9,13,8,5,10,16,22,18,11,8,14,10,7,5,8,12,9,6,4,7,11,19,14,8,6,9,14,20,17,12,7,11,8,5,8,14,11,6,9,13,7,5,8,4];

function PlaybackProgress({ audioRef, failed }: {
  audioRef: React.RefObject<HTMLAudioElement | null>;
  failed: boolean;
}) {
  const [time, setTime] = useState(0);
  const [duration, setDuration] = useState(0);
  useEffect(() => {
    const el = audioRef.current;
    if (!el) return;
    const update = () => {
      setTime(el.currentTime);
      setDuration(Number.isFinite(el.duration) ? el.duration : 0);
    };
    update();
    el.addEventListener("timeupdate", update);
    el.addEventListener("durationchange", update);
    return () => {
      el.removeEventListener("timeupdate", update);
      el.removeEventListener("durationchange", update);
    };
  }, [audioRef]);
  if (failed) return <p className="mini-error" role="status">这首歌暂时放不了，试试下一首</p>;
  const current = Math.min(time, duration);
  const progress = duration ? (current / duration) * 100 : 0;
  return (
    <div className="music-progress">
      <span>{fmtTime(current)}</span>
      <div className="music-seek">
        <div className="music-ticks" aria-hidden="true">
          {ticks.map((height, i) => (
            <i key={i} style={{ height }} data-filled={i * 100 <= progress * (ticks.length - 1) || undefined} />
          ))}
        </div>
        <input
          type="range"
          aria-label="播放进度"
          aria-valuetext={`${fmtTime(current)} / ${fmtTime(duration)}`}
          disabled={!duration}
          min={0}
          max={duration}
          step={0.5}
          value={current}
          onChange={event => {
            const next = event.currentTarget.valueAsNumber;
            if (audioRef.current) audioRef.current.currentTime = next;
            setTime(next);
          }}
        />
      </div>
      <span>{duration ? fmtTime(duration) : "–:––"}</span>
    </div>
  );
}


type Track=Pick<Share,"id"|"title"|"url">;

function useDeck(){
  const [queue,setQueue]=useState<Track[]>([]);
  const [current,setCurrent]=useState("");
  const [playing,setPlaying]=useState(false);
  const [failed,setFailed]=useState(false);
  const [collapsed,setCollapsed]=useState(false);
  const audioRef=useRef<HTMLAudioElement>(null);
  const index=queue.findIndex(t=>t.id===current);
  const track=queue[index];
  function play(id:string,tracks=queue){
    const next=tracks.find(t=>t.id===id);
    const audio=audioRef.current;
    if(!audio||!next)return;
    if(current===id&&!audio.paused){audio.pause();return}
    setQueue(tracks);
    setCurrent(id);
    setFailed(false);
    if(current!==id || audio.error)audio.src="/api/music/"+next.url;
    audio.play().catch(error=>{if(error.name!=="AbortError")setFailed(true)});
  }
  function step(delta:number){
    if(queue.length>1)play(queue[(index+delta+queue.length)%queue.length].id);
    else if(track&&audioRef.current){
      audioRef.current.currentTime=0;
      if(audioRef.current.paused)play(track.id);
    }
  }
  function stop(){
    const audio=audioRef.current;
    if(audio){audio.pause();audio.removeAttribute("src");audio.load()}
    setCurrent("");setQueue([]);setPlaying(false);setFailed(false);
  }
  return {play,stop,step,track,playing,setPlaying,failed,setFailed,collapsed,setCollapsed,audioRef,queue};
}
const Player=createContext<ReturnType<typeof useDeck>|null>(null);
export function usePlayer(){
  const player=useContext(Player);
  if(!player)throw Error("Missing player");
  return player;
}
export function PlayerProvider({children}:{children:React.ReactNode}){
  const path=usePathname();
  const deck=useDeck();
  const {audioRef,track,queue,step,setPlaying,setFailed}=deck;
  usePlayback(audioRef,track?.id);
  const studio=path.startsWith("/studio");
  useEffect(()=>{if(studio)audioRef.current?.pause()},[studio,audioRef]);
  return <Player.Provider value={deck}>
    <audio ref={audioRef} preload="none"
      onPlaying={()=>{setPlaying(true);if(track)activity({type:"play",id:track.id})}}
      onPause={()=>setPlaying(false)}
      onEnded={()=>queue.length>1?step(1):setPlaying(false)}
      onError={()=>{if(track){setFailed(true);setPlaying(false)}}}
      onCanPlay={()=>setFailed(false)}/>
    {children}
    {track && path!=="/about" && !studio && <FloatingPlayer tracks={queue} docked={path==="/"}/>}
  </Player.Provider>
}

type PlayerProps = { tracks: Track[]; onStart?: () => void };

function FloatingPlayer({tracks,onStart,docked,ref}:PlayerProps & {docked:boolean;ref?:React.Ref<HTMLButtonElement>}) {
  const deck = usePlayer();
  const track = deck.track ?? tracks[0];
  if (!track) return null;
  const panel = docked ? "home-player" : undefined;
  return <>
    {docked && (
      <button ref={ref} className="player-dock" popoverTarget={panel} aria-label="展开或收起音乐播放器"
        title={track.title} data-playing={deck.playing || undefined}>
        <Music2 size={19} aria-hidden="true" />
      </button>
    )}
    <div key={panel ?? "reading"} id={panel} popover={docked ? "auto" : undefined} className="carry-player">
      <PlayerControls tracks={tracks} onStart={onStart}/>
      <button aria-label="关闭播放器" popoverTarget={panel} popoverTargetAction={docked ? "hide" : undefined}
        onClick={deck.stop}><X size={17}/></button>
    </div>
  </>;
}

export function AboutPlayer(props: PlayerProps) {
  const {track} = usePlayer();
  const available = !!(track || props.tracks.length);
  const inline = useRef<HTMLElement>(null);
  const dock = useRef<HTMLButtonElement>(null);
  const start = useRef<DOMRect | undefined>(undefined);
  const [docked, setDocked] = useState(false);

  useEffect(() => {
    const player = inline.current;
    if (!player || !available) return;
    const header = document.querySelector<HTMLElement>("[data-home-header]");
    let observer: IntersectionObserver;
    let previous: boolean | undefined;
    // 播放按钮还在视野内时开始移动。首次加载或恢复滚动位置时直接就位。
    const observe = () => {
      const top = header?.offsetHeight ?? 0;
      observer?.disconnect();
      observer = new IntersectionObserver(([entry]) => {
        const next = entry.intersectionRatio < .88 && entry.boundingClientRect.top < top;
        if (next === previous) return;
        if (previous !== undefined) {
          const origin = next ? player.querySelector(".mini-disc") : dock.current;
          const rect = origin?.getBoundingClientRect();
          // 快速滚动可能跳过整个页头，从顶栏下沿开始，避免动画大半程在屏幕外。
          if (next && rect && rect.top < top) rect.y = top;
          start.current = rect;
        }
        previous = next;
        setDocked(next);
      }, {rootMargin: `-${top}px 0px 0px`, threshold: .88});
      observer.observe(player);
    };
    const resize = new ResizeObserver(observe);
    if (header) resize.observe(header);
    else observe();
    return () => { resize.disconnect(); observer?.disconnect(); };
  }, [available]);

  useLayoutEffect(() => {
    const from = start.current;
    start.current = undefined;
    const target = docked ? dock.current : inline.current?.querySelector<HTMLElement>(".mini-disc");
    if (!from || !target) return;
    const flight = flyIcon(target, from);
    return () => flight?.cancel();
  }, [docked]);

  if (!available) return null;
  return <>
    <PlayerControls {...props} ref={inline} inert={docked}/>
    {docked && createPortal(<FloatingPlayer {...props} ref={dock} docked/>, document.body)}
  </>;
}

function PlayerControls({tracks,onStart,ref,inert}:PlayerProps & {ref?:React.Ref<HTMLElement>;inert?:boolean}){
  const detailId = useId();
  const deck=usePlayer();
  const {audioRef,playing,collapsed,setCollapsed,failed}=deck;
  const track=deck.track??tracks[0];
  if(!track)return null;
  const [title,...artists]=track.title.split(" · ");
  function play(id:string){onStart?.();deck.play(id,deck.track?deck.queue:tracks)}
  function step(delta:number){
    onStart?.();
    if(deck.track)deck.step(delta);
    else if(tracks.length)deck.play(tracks[(delta+tracks.length)%tracks.length].id,tracks);
  }
  return (
          <aside ref={ref} inert={inert} aria-label="音乐播放器" className="mini-player" data-playing={playing || undefined}>
            <div className="mini-controls">
              <button className="mini-disc" aria-label={playing ? "暂停" : "播放"} onClick={() => play(track.id)}>
                {playing ? <Pause size={18} fill="currentColor" /> : <Play size={18} fill="currentColor" />}
              </button>
              <p key={track.id} className="mini-track" aria-live="polite" title={track.title}>
                <strong>{playing && <span aria-hidden="true" className="deck-bars"><i/><i/><i/></span>}{title}</strong>
                {artists.length > 0 && <span>{artists.join(" · ")}</span>}
              </p>
              <button aria-label="上一首" onClick={() => step(-1)}><SkipBack size={18} /></button>
              <button aria-label="下一首" onClick={() => step(1)}><SkipForward size={18} /></button>
              {!failed && <button aria-label={collapsed ? "展开进度" : "收起进度"} aria-expanded={!collapsed} aria-controls={detailId} onClick={() => setCollapsed(!collapsed)}>
                <ChevronDown className={collapsed ? "" : "rotate-180"} size={18} />
              </button>}
            </div>
            <div id={detailId} className="mini-detail" inert={collapsed && !failed}>
              <div><PlaybackProgress key={track.id} audioRef={audioRef} failed={failed} /></div>
            </div>
          </aside>
  );
}
