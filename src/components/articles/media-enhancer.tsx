/**
 * 文章页媒体增强器（客户端组件）
 * 扫描正文中带 data-chapters 的 video，在其下方注入章节条：
 * - 进度比例条上用黄点标出每个章节位置
 * - 章节按钮列表，点击跳转到对应时间点
 */
"use client";

import { useEffect, useState } from "react";
import { Lightbox, type LightboxPhoto } from "@/components/media/lightbox";

interface Chapter {
  t: number;
  label: string;
}

function fmt(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${s.toString().padStart(2, "0")}`;
}

/** 给单个视频注入章节条 */
function enhanceVideo(video: HTMLVideoElement) {
  // 防止重复注入
  if (video.dataset.enhanced) return;
  const raw = video.getAttribute("data-chapters");
  if (!raw) return;

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return;
  }
  if (!Array.isArray(parsed)) return;
  const chapters = parsed.filter((value): value is Chapter => {
    if (!value || typeof value !== "object") return false;
    const chapter = value as Record<string, unknown>;
    return (
      typeof chapter.t === "number" &&
      Number.isFinite(chapter.t) &&
      chapter.t >= 0 &&
      typeof chapter.label === "string"
    );
  });
  if (chapters.length === 0) return;
  video.dataset.enhanced = "1";

  const container = document.createElement("div");
  container.className = "chapter-nav";

  const build = () => {
    container.innerHTML = "";

    // 比例条：章节位置用黄点标记
    if (video.duration && isFinite(video.duration)) {
      const bar = document.createElement("div");
      bar.className = "chapter-bar";
      chapters.forEach((ch) => {
        const dot = document.createElement("span");
        dot.className = "chapter-dot";
        const position = Math.min(100, Math.max(0, (ch.t / video.duration) * 100));
        dot.style.left = `${position}%`;
        dot.title = `${fmt(ch.t)} ${ch.label}`;
        dot.onclick = () => {
          video.currentTime = ch.t;
          void video.play().catch(() => {});
        };
        bar.appendChild(dot);
      });
      container.appendChild(bar);
    }

    // 章节按钮列表
    const list = document.createElement("div");
    list.className = "chapter-list";
    chapters.forEach((ch) => {
      const btn = document.createElement("button");
      btn.className = "chapter-item";
      btn.textContent = `${fmt(ch.t)} ${ch.label}`;
      btn.onclick = () => {
        video.currentTime = ch.t;
        void video.play().catch(() => {});
      };
      list.appendChild(btn);
    });
    container.appendChild(list);
  };

  // duration 需要元数据加载完成才可用
  if (video.readyState >= 1) build();
  else video.addEventListener("loadedmetadata", build, { once: true });

  video.insertAdjacentElement("afterend", container);
}

export function MediaEnhancer() {
  const [photos, setPhotos] = useState<LightboxPhoto[]>([]);
  const [open, setOpen] = useState<number | null>(null);

  useEffect(() => {
    document
      .querySelectorAll<HTMLVideoElement>(".article-content video[data-chapters]")
      .forEach(enhanceVideo);

    // 正文图片点击放大：同一篇文章的所有图片组成一个灯箱序列
    const containers = document.querySelectorAll(".article-content");
    const onClick = (e: Event) => {
      if (!(e.target instanceof HTMLImageElement)) return;
      const imgs = Array.from(document.querySelectorAll<HTMLImageElement>(".article-content img"));
      const i = imgs.indexOf(e.target);
      if (i < 0) return;
      setPhotos(imgs.map(img => ({ url: img.currentSrc || img.src, caption: img.alt })));
      setOpen(i);
    };
    containers.forEach(el => el.addEventListener("click", onClick));
    return () => containers.forEach(el => el.removeEventListener("click", onClick));
  }, []);

  return open !== null ? (
    <Lightbox photos={photos} index={open} onIndex={setOpen} onClose={() => setOpen(null)} />
  ) : null;
}
