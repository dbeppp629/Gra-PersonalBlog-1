/**
 * “关于我”分享流 + 迷你播放器（Client Component）
 * 版式：左侧大号日期，右侧一句话配一张图 / 视频 / 歌 / 链接；播放器桌面固定在右侧，手机吸附在顶部
 */
"use client";

import { useEffect, useRef, useState } from "react";
import { ChevronDown, Disc3, ExternalLink, Pause, Play, SkipBack, SkipForward } from "lucide-react";
import { Lightbox } from "@/components/media/lightbox";
import type { Share } from "@/lib/server/shares";

function fmtTime(s: number) {
  if (!Number.isFinite(s)) return "0:00";
  return `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
}

function DateMark({ iso }: { iso: string }) {
  const d = new Date(iso);
  return (
    <div className="font-display leading-none lg:w-44 lg:shrink-0 lg:text-right">
      <span className="text-5xl font-black lg:text-6xl whitespace-nowrap">
        {String(d.getMonth() + 1).padStart(2, "0")}.{String(d.getDate()).padStart(2, "0")}
      </span>
      <span className="ml-3 text-lg font-bold opacity-70 lg:ml-0 lg:block lg:pt-1">{d.getFullYear()}</span>
    </div>
  );
}

export function AboutBoard({ shares }: { shares: Share[] }) {
  const tracks = shares.filter((s) => s.kind === "music");
  const images = shares.filter((s) => s.kind === "image");

  const [currentId, setCurrentId] = useState<string | null>(null);
  const [auto, setAuto] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const [lightbox, setLightbox] = useState<number | null>(null);
  const audioRef = useRef<HTMLAudioElement>(null);
  const [playing, setPlaying] = useState(false);
  const [time, setTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [failed, setFailed] = useState(false);

  // 音频可能在水合前已加载完元数据，补读一次时长
  useEffect(() => {
    const el = audioRef.current;
    if (el && Number.isFinite(el.duration)) setDuration(el.duration);
  }, [currentId]);

  const index = Math.max(0, tracks.findIndex((t) => t.id === currentId));
  const track = tracks[index];
  const play = (id: string) => {
    setCurrentId(id);
    setAuto(true);
    setCollapsed(false);
  };
  const step = (d: number) => play(tracks[(index + d + tracks.length) % tracks.length].id);

  const [view, setView] = useState<"wall" | "line">("wall");
  const [filter, setFilter] = useState<Share["kind"] | "all">("all");
  const visible = shares.filter((s) => filter === "all" || (filter === "video" ? s.kind === "video" || s.kind === "embed" : s.kind === filter));
  const filters: { key: Share["kind"] | "all"; label: string }[] = [
    { key: "all", label: "全部" },
    { key: "image", label: "图片" },
    { key: "video", label: "影片" },
    { key: "music", label: "音乐" },
    { key: "link", label: "链接" },
  ];

  // 拼贴墙卡片配色：循环使用，文字色随底色
  const tones = [
    "bg-[var(--color-accent)] text-[var(--color-onyx)]",
    "bg-[var(--color-onyx)] text-[#f3efe5]",
    "bg-[var(--color-primary)] text-[#f3efe5]",
    "bg-[#f3efe5] text-[#0d0d12] ring-4 ring-inset ring-[#0d0d12]",
  ];
  const tilts = ["md:-rotate-1", "md:rotate-1", "md:rotate-0", "md:-rotate-[0.5deg]"];

  const media = (s: Share, wall: boolean) => {
    const gap = wall ? "mt-4" : "mt-5";
    if (s.kind === "image")
      return (
        <button className={`${gap} block w-full cursor-zoom-in`} onClick={() => setLightbox(images.findIndex((i) => i.id === s.id))}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={s.url} alt={s.text} loading="lazy" className={`w-full object-cover ${wall ? "" : "max-h-[70vh]"}`} />
        </button>
      );
    if (s.kind === "video") return <video src={s.url} controls preload="metadata" className={`${gap} aspect-video w-full bg-black`} />;
    if (s.kind === "embed")
      return (
        <iframe src={s.url} title={s.text} loading="lazy" allowFullScreen referrerPolicy="strict-origin-when-cross-origin" className={`${gap} aspect-video w-full border-0 bg-black`} />
      );
    if (s.kind === "music")
      return (
        <button
          onClick={() => play(s.id)}
          className={`${gap} flex w-full items-center gap-4 text-left ${wall ? "" : "bg-[var(--color-accent)] p-5 text-[var(--color-onyx)]"}`}
        >
          <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full bg-[var(--color-onyx)] text-[var(--color-accent)]">
            <Play className="h-6 w-6" />
          </span>
          <span className="min-w-0 font-display text-2xl font-black leading-tight">{s.title}</span>
        </button>
      );
    return (
      <a
        href={s.url}
        target="_blank"
        rel="noopener noreferrer nofollow"
        className={`${gap} flex items-center justify-between gap-4 ${wall ? "underline decoration-4 underline-offset-4" : "bg-[var(--color-onyx)] p-5 text-[#f3efe5] transition-colors hover:bg-[var(--color-primary)]"}`}
      >
        <span className="min-w-0 truncate font-display text-2xl font-black">{s.title}</span>
        <ExternalLink className="h-6 w-6 shrink-0" />
      </a>
    );
  };

  return (
    <div className="grid gap-8 lg:grid-cols-[1fr_300px] lg:gap-14">
      {/* 迷你播放器 */}
      {track && (
        <aside className="sticky top-[88px] z-30 order-first lg:top-24 lg:order-last lg:self-start">
          <div className="border-4 border-[var(--color-onyx)] bg-[var(--color-accent)] text-[var(--color-onyx)]">
            <div className="flex items-center gap-2 px-3 py-2">
              <Disc3 className={`h-6 w-6 shrink-0 ${playing ? "animate-spin [animation-duration:6s]" : ""}`} />
              <p className="min-w-0 flex-1 truncate text-lg font-black">{track.title}</p>
              <button aria-label="上一首" onClick={() => step(-1)}>
                <SkipBack className="h-5 w-5" />
              </button>
              <button aria-label="下一首" onClick={() => step(1)}>
                <SkipForward className="h-5 w-5" />
              </button>
              <button aria-label={collapsed ? "展开" : "收起"} onClick={() => setCollapsed(!collapsed)}>
                <ChevronDown className={`h-5 w-5 transition-transform ${collapsed ? "rotate-180" : ""}`} />
              </button>
            </div>
            <audio
              ref={audioRef}
              key={track.id}
              src={`/api/music/${track.url}`}
              autoPlay={auto}
              preload="metadata"
              onPlay={() => setPlaying(true)}
              onPause={() => setPlaying(false)}
              onEnded={() => (tracks.length > 1 ? step(1) : setPlaying(false))}
              onTimeUpdate={(e) => setTime(e.currentTarget.currentTime)}
              onLoadedMetadata={(e) => setDuration(e.currentTarget.duration)}
              onDurationChange={(e) => setDuration(e.currentTarget.duration)}
              onEmptied={() => {
                setTime(0);
                setDuration(0);
              }}
              onError={() => setFailed(true)}
              onCanPlay={() => setFailed(false)}
            />
            {/* 收起时只隐藏，不卸载，音乐继续播放 */}
            <div className={`flex items-center gap-3 bg-[var(--color-onyx)] px-3 text-[#f3efe5] ${collapsed ? "hidden" : "py-3"}`}>
              <button
                aria-label={playing ? "暂停" : "播放"}
                onClick={() => {
                  const el = audioRef.current;
                  if (!el) return;
                  if (el.paused) {
                    setAuto(true);
                    el.play().catch(() => setFailed(true));
                  } else el.pause();
                }}
                className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[var(--color-accent)] text-[var(--color-onyx)]"
              >
                {playing ? <Pause className="h-5 w-5" /> : <Play className="h-5 w-5" />}
              </button>
              <div className="min-w-0 flex-1">
                <input
                  type="range"
                  aria-label="进度"
                  min={0}
                  max={duration || 0}
                  step={0.5}
                  value={Math.min(time, duration || 0)}
                  onChange={(e) => {
                    if (audioRef.current) audioRef.current.currentTime = Number(e.target.value);
                  }}
                  className="h-2 w-full cursor-pointer accent-[#e6ff3d]"
                />
                <p className="mt-1 text-xs font-bold tabular-nums opacity-70">
                  {failed ? "这首歌暂时放不了，试试下一首" : `${fmtTime(time)} / ${fmtTime(duration)}`}
                </p>
              </div>
            </div>
          </div>
        </aside>
      )}

      <div className="min-w-0">
        {/* 视图与类型切换 */}
        <div className="mb-10 flex flex-wrap items-center justify-between gap-4">
          <div className="flex flex-wrap gap-2">
            {filters.map((f) => (
              <button
                key={f.key}
                onClick={() => setFilter(f.key)}
                className={`rounded-full px-5 py-2 text-lg font-black transition-colors ${
                  filter === f.key
                    ? "bg-[var(--color-onyx)] text-[#f3efe5]"
                    : "bg-[var(--color-accent)] text-[var(--color-onyx)] hover:bg-[var(--color-primary)] hover:text-[#f3efe5]"
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>
          <div className="flex gap-2">
            {(
              [
                ["wall", "拼贴墙"],
                ["line", "时间线"],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                onClick={() => setView(key)}
                className={`border-b-4 px-1 text-lg font-black transition-colors ${
                  view === key ? "border-[var(--color-primary)]" : "border-transparent opacity-50 hover:opacity-100"
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {visible.length === 0 && <p className="py-10 text-2xl font-black opacity-60">这一类还没有分享。</p>}

        {view === "wall" ? (
          <ul className="columns-1 gap-6 md:columns-2 2xl:columns-3 [&>li]:mb-6">
            {visible.map((s, i) => {
              const d = new Date(s.createdAt);
              return (
                <li
                  key={s.id}
                  className={`break-inside-avoid p-6 transition-transform duration-300 hover:z-10 hover:rotate-0 hover:scale-[1.02] ${tones[i % tones.length]} ${tilts[i % tilts.length]}`}
                >
                  <p className="font-display text-4xl font-black leading-none opacity-90">
                    {String(d.getMonth() + 1).padStart(2, "0")}.{String(d.getDate()).padStart(2, "0")}
                    <span className="ml-2 text-base font-bold opacity-60">{d.getFullYear()}</span>
                  </p>
                  {s.text && (
                    <p className="mt-4 font-serif text-2xl font-black leading-snug [text-wrap:balance] [overflow-wrap:anywhere]">
                      {s.text}
                    </p>
                  )}
                  {media(s, true)}
                </li>
              );
            })}
          </ul>
        ) : (
          <ol className="space-y-14 lg:space-y-20">
            {visible.map((s) => (
              <li key={s.id} className="flex flex-col gap-4 lg:flex-row lg:gap-10">
                <DateMark iso={s.createdAt} />
                <div className="min-w-0 flex-1">
                  {s.text && (
                    <p className="font-serif text-3xl font-black leading-snug [text-wrap:balance] [overflow-wrap:anywhere] lg:text-4xl">
                      {s.text}
                    </p>
                  )}
                  {media(s, false)}
                </div>
              </li>
            ))}
          </ol>
        )}
      </div>

      {lightbox !== null && lightbox >= 0 && (
        <Lightbox
          photos={images.map((i) => ({ url: i.url, caption: i.text }))}
          index={lightbox}
          onIndex={setLightbox}
          onClose={() => setLightbox(null)}
        />
      )}
    </div>
  );
}
