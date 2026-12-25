"use client";

import { usePlayback } from "../layout/content-tracking";
import { useRef, useState } from "react";
import Image from "next/image";
import { AudioLines, Film, Images, Link2, Play, X } from "lucide-react";
import type { Share } from "@/lib/server/shares";

export type Category = "image" | "video" | "music" | "link" | "text" | "movie" | "game";
export const categories = {
  text:{label:"随记",icon:Images}, movie:{label:"放映室",icon:Film}, game:{label:"游戏库",icon:Images},
  image: { label: "图片", icon: Images },
  video: { label: "视频", icon: Film },
  music: { label: "唱片架", icon: AudioLines },
  link: { label: "网络集", icon: Link2 },
};
export const categoryOf = (s: Share) => s.kind === "embed" ? "video" : s.kind;
export function hostname(url: string) {
  try { return new URL(url).hostname.replace(/^www\./, ""); }
  catch { return ""; }
}

function filmSource(item: Share) {
  if (item.kind === "video") return { src: item.url, provider: "VIDEO" };
  const url = new URL(item.url);
  const yt = url.pathname.match(/^\/embed\/([\w-]{6,20})$/)?.[1];
  url.searchParams.set("autoplay", "1");
  return {
    src: url.href,
    provider: yt ? "YouTube" : "bilibili",
    cover: yt ? `https://i.ytimg.com/vi/${yt}/hqdefault.jpg` : `/api/film-cover?id=${encodeURIComponent(item.id)}`,
  };
}

// 封面不可用时保留播放入口，避免嵌入页在滚动、切换分类时自行加载。
function FilmPoster({ item }: { item: Share }) {
  const [failed, setFailed] = useState(false);
  const { src, cover, provider } = filmSource(item);
  if (failed) return <span className="poster-fallback">{provider}</span>;
  return cover
    ? <Image fill unoptimized src={cover} alt="" onError={() => setFailed(true)} />
    : <video src={src + "#t=0.1"} muted preload="metadata" playsInline onError={() => setFailed(true)} />;
}

export function FilmFrame({ item, showing, toggle }: {
  item: Share; showing: boolean; toggle: () => void;
}) {
  const { src } = filmSource(item);
  const video=useRef<HTMLVideoElement>(null);
  usePlayback(video,showing?item.id:undefined);
  if (!showing) return (
    <button className="film-frame" aria-label={`播放视频 ${item.text}`} onClick={toggle}>
      <FilmPoster item={item} />
      <span className="film-play"><Play fill="currentColor" /></span>
    </button>
  );
  return (
    <div className="film-frame">
      {item.kind === "video" ? <video ref={video} src={src} controls autoPlay playsInline /> :
        <iframe src={src} title={item.text || "影片"} allow="autoplay; fullscreen; picture-in-picture"
          referrerPolicy="strict-origin-when-cross-origin" allowFullScreen />}
      <button className="film-close" aria-label="关闭视频" onClick={toggle}><X size={18} /></button>
    </div>
  );
}
