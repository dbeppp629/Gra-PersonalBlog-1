/**
 * 视频工具弹窗
 * 三种模式：
 * - insert：插入视频（本地上传 / URL，自动识别 B 站、YouTube 转嵌入）
 * - trim：简单剪辑——设置播放起止秒数（利用 URL 片段 #t=start,end，浏览器原生支持）
 * - chapters：章节标记——在进度条上打标记点，读者可点击跳转
 */
"use client";

import { useRef, useState } from "react";
import { X, Check, Plus, Trash2, Upload, Link2 } from "lucide-react";
import { escapeHtmlAttribute } from "@/lib/utils";

/** 章节标记 */
export interface Chapter {
  /** 秒 */
  t: number;
  label: string;
}

/** 秒 → mm:ss */
export function fmtTime(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${s.toString().padStart(2, "0")}`;
}

/** 把外部视频页链接转成嵌入地址；无法识别时原样返回（视为直链 mp4 等） */
export function toEmbedUrl(url: string): { type: "iframe" | "video"; url: string } {
  const bili = url.match(/bilibili\.com\/video\/(BV\w+)/);
  if (bili) return { type: "iframe", url: `//player.bilibili.com/player.html?bvid=${bili[1]}&high_quality=1` };
  const yt = url.match(/(?:youtube\.com\/watch\?v=|youtu\.be\/)([\w-]+)/);
  if (yt) return { type: "iframe", url: `https://www.youtube.com/embed/${yt[1]}` };
  return { type: "video", url };
}

/* ---------------- 插入视频 ---------------- */

export function VideoInsertModal({
  onInsert,
  onClose,
}: {
  /** 返回要插入的 HTML 片段 */
  onInsert: (html: string) => void;
  onClose: () => void;
}) {
  const [tab, setTab] = useState<"upload" | "url">("upload");
  const [url, setUrl] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);

  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState("");

  /** 本地文件：上传到服务器后插入 video 标签（失败时提示，不再使用刷新即失效的临时地址） */
  const handleFile = async (file: File) => {
    setUploading(true);
    setError("");
    try {
      const form = new FormData();
      form.append("file", file);
      const res = await fetch("/api/media", { method: "POST", body: form });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error ?? "上传失败");
      onInsert(
        `<video controls preload="metadata" class="max-w-full rounded-lg my-4" data-chapters="[]"><source src="${escapeHtmlAttribute(data.item.url)}" type="${escapeHtmlAttribute(file.type)}">您的浏览器不支持视频播放。</video>`
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : "上传失败");
      setUploading(false);
    }
  };

  /** URL 插入：嵌入页用 iframe，直链用 video */
  const handleUrl = () => {
    const u = url.trim();
    if (!u) return;
    const { type, url: finalUrl } = toEmbedUrl(u);
    const safeUrl = escapeHtmlAttribute(finalUrl);
    if (type === "iframe") {
      onInsert(
        `<div class="my-4 rounded-2xl overflow-hidden aspect-video bg-black"><iframe src="${safeUrl}" class="w-full h-full" frameborder="0" allowfullscreen></iframe></div>`
      );
    } else {
      onInsert(
        `<video controls preload="metadata" class="max-w-full rounded-lg my-4" data-chapters="[]"><source src="${safeUrl}">您的浏览器不支持视频播放。</video>`
      );
    }
  };

  return (
    <ModalShell title="插入视频" onClose={onClose}>
      {/* 来源切换 */}
      <div className="flex gap-2 mb-4">
        <button
          onClick={() => setTab("upload")}
          className={`flex items-center gap-1.5 px-4 py-1.5 rounded-full text-sm transition-colors ${
            tab === "upload"
              ? "bg-[var(--color-accent)] text-[var(--color-onyx)] font-semibold"
              : "border border-[color:var(--color-line)]"
          }`}
        >
          <Upload className="w-4 h-4" /> 本地上传
        </button>
        <button
          onClick={() => setTab("url")}
          className={`flex items-center gap-1.5 px-4 py-1.5 rounded-full text-sm transition-colors ${
            tab === "url"
              ? "bg-[var(--color-accent)] text-[var(--color-onyx)] font-semibold"
              : "border border-[color:var(--color-line)]"
          }`}
        >
          <Link2 className="w-4 h-4" /> 视频链接
        </button>
      </div>

      {tab === "upload" ? (
        <button
          onClick={() => fileRef.current?.click()}
          disabled={uploading}
          className="w-full py-10 rounded-2xl border-2 border-dashed border-[color:var(--color-line)] hover:border-[var(--color-primary)] text-sm text-[color:var(--color-ink-soft)]/60 transition-colors"
        >
          {uploading ? "上传中…" : "点击选择视频文件（MP4 / WebM，≤200MB，会保存到媒体库）"}
        </button>
      ) : (
        <div className="space-y-2">
          <input
            type="text"
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            placeholder="粘贴 B 站 / YouTube 页面链接，或 MP4 直链"
            className="w-full px-4 py-2 rounded-full border border-[color:var(--color-line)] bg-transparent outline-none text-sm focus:border-[var(--color-primary)]"
          />
          <button
            onClick={handleUrl}
            disabled={!url.trim()}
            className="flex items-center gap-1 px-4 py-1.5 rounded-2xl bg-[var(--color-accent)] text-[var(--color-onyx)] text-sm font-semibold hover:bg-[var(--color-accent-dark)] disabled:opacity-50 transition-colors"
          >
            <Check className="w-4 h-4" /> 插入
          </button>
        </div>
      )}

      {error && <p className="mt-3 text-sm font-bold text-[var(--color-primary)]">{error}</p>}
      <input
        ref={fileRef}
        type="file"
        accept="video/mp4,video/webm"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) handleFile(f);
        }}
      />
    </ModalShell>
  );
}

/* ---------------- 剪辑 ---------------- */

export function VideoTrimModal({
  src,
  duration,
  start: initStart,
  end: initEnd,
  onApply,
  onClose,
}: {
  src: string;
  duration: number;
  start: number;
  end: number;
  /** 应用剪辑区间（秒） */
  onApply: (start: number, end: number) => void;
  onClose: () => void;
}) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [start, setStart] = useState(initStart);
  const [end, setEnd] = useState(initEnd || duration);

  const valid = start >= 0 && end > start;

  return (
    <ModalShell title="剪辑视频（设置播放区间）" onClose={onClose}>
      <video ref={videoRef} src={src} controls className="w-full rounded-2xl bg-black mb-3" />

      <div className="grid grid-cols-2 gap-3 mb-4">
        {(
          [
            { label: "开始（秒）", value: start, set: setStart },
            { label: "结束（秒）", value: end, set: setEnd },
          ] as const
        ).map((f) => (
          <div key={f.label}>
            <label className="block text-xs text-[color:var(--color-ink-soft)]/60 mb-1">{f.label}</label>
            <div className="flex items-center gap-2">
              <input
                type="number"
                min={0}
                step="0.5"
                value={f.value}
                onChange={(e) => f.set(parseFloat(e.target.value) || 0)}
                className="w-full px-2 py-1.5 rounded border border-[color:var(--color-line)] bg-transparent text-sm outline-none focus:border-[var(--color-primary)]"
              />
              {/* 一键取预览视频的当前播放时间 */}
              <button
                onClick={() => f.set(Math.floor((videoRef.current?.currentTime ?? 0) * 2) / 2)}
                className="shrink-0 px-2 py-1.5 rounded border border-[color:var(--color-line)] text-xs hover:border-[var(--color-primary)] hover:text-[var(--color-primary)] transition-colors"
                title="取当前播放时间"
              >
                当前
              </button>
            </div>
          </div>
        ))}
      </div>

      {!valid && <p className="text-xs text-[var(--color-danger)] mb-2">结束时间必须大于开始时间</p>}

      <div className="flex justify-end gap-2">
        <button onClick={onClose} className="px-4 py-1.5 rounded-full text-sm border border-[color:var(--color-line)]">
          取消
        </button>
        <button
          onClick={() => valid && onApply(start, end)}
          disabled={!valid}
          className="flex items-center gap-1 px-4 py-1.5 rounded-2xl bg-[var(--color-accent)] text-[var(--color-onyx)] text-sm font-semibold hover:bg-[var(--color-accent-dark)] disabled:opacity-50 transition-colors"
        >
          <Check className="w-4 h-4" /> 应用（{fmtTime(start)} - {fmtTime(end)}）
        </button>
      </div>
    </ModalShell>
  );
}

/* ---------------- 章节标记 ---------------- */

export function VideoChaptersModal({
  src,
  chapters: initChapters,
  onApply,
  onClose,
}: {
  src: string;
  chapters: Chapter[];
  onApply: (chapters: Chapter[]) => void;
  onClose: () => void;
}) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [chapters, setChapters] = useState<Chapter[]>(initChapters);
  const [label, setLabel] = useState("");

  /** 在预览视频当前时间点添加一个章节标记 */
  const addChapter = () => {
    const t = Math.floor(videoRef.current?.currentTime ?? 0);
    const next = [...chapters, { t, label: label.trim() || `章节 ${chapters.length + 1}` }];
    // 按时间排序
    next.sort((a, b) => a.t - b.t);
    setChapters(next);
    setLabel("");
  };

  return (
    <ModalShell title="视频章节标记" onClose={onClose}>
      <video ref={videoRef} src={src} controls className="w-full rounded-2xl bg-black mb-3" />

      {/* 添加章节 */}
      <div className="flex items-center gap-2 mb-3">
        <input
          type="text"
          value={label}
          onChange={(e) => setLabel(e.target.value)}
          placeholder="章节标题，如：环境搭建"
          className="flex-1 px-2 py-1.5 rounded border border-[color:var(--color-line)] bg-transparent text-sm outline-none focus:border-[var(--color-primary)]"
        />
        <button
          onClick={addChapter}
          className="flex items-center gap-1 px-4 py-1.5 rounded-full bg-[var(--color-accent)] text-[var(--color-onyx)] text-sm font-semibold hover:bg-[var(--color-accent-dark)] transition-colors"
        >
          <Plus className="w-4 h-4" /> 在当前时间添加
        </button>
      </div>

      {/* 章节列表：点击时间可跳转预览 */}
      <ul className="max-h-40 overflow-y-auto divide-y divide-[color:var(--color-line)] mb-4">
        {chapters.length === 0 && (
          <li className="py-3 text-xs text-[color:var(--color-ink-soft)]/50">暂无章节：先播放视频到目标位置，再点「在当前时间添加」</li>
        )}
        {chapters.map((ch, i) => (
          <li key={i} className="py-2 flex items-center gap-3 text-sm">
            <button
              onClick={() => {
                if (videoRef.current) videoRef.current.currentTime = ch.t;
              }}
              className="font-mono text-xs px-1.5 py-0.5 rounded bg-[var(--color-accent)]/40 hover:bg-[var(--color-accent)] transition-colors"
              title="跳转预览"
            >
              {fmtTime(ch.t)}
            </button>
            <span className="flex-1 truncate">{ch.label}</span>
            <button
              onClick={() => setChapters(chapters.filter((_, j) => j !== i))}
              className="p-1 text-[color:var(--color-ink-soft)]/50 hover:text-[var(--color-danger)] transition-colors"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          </li>
        ))}
      </ul>

      <div className="flex justify-end gap-2">
        <button onClick={onClose} className="px-4 py-1.5 rounded-full text-sm border border-[color:var(--color-line)]">
          取消
        </button>
        <button
          onClick={() => onApply(chapters)}
          className="flex items-center gap-1 px-4 py-1.5 rounded-2xl bg-[var(--color-accent)] text-[var(--color-onyx)] text-sm font-semibold hover:bg-[var(--color-accent-dark)] transition-colors"
        >
          <Check className="w-4 h-4" /> 保存章节（{chapters.length} 个）
        </button>
      </div>
    </ModalShell>
  );
}

/* ---------------- 通用弹窗壳 ---------------- */

function ModalShell({
  title,
  onClose,
  children,
}: {
  title: string;
  onClose: () => void;
  children: React.ReactNode;
}) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[var(--color-onyx)]/60 p-4">
      <div className="ui-panel w-full max-w-xl bg-[var(--color-paper)] border-4 border-[var(--color-ink)] shadow-2xl">
        <div className="flex items-center justify-between px-4 py-3 border-b border-[color:var(--color-line)]">
          <h4 className="font-semibold text-sm">{title}</h4>
          <button onClick={onClose} className="p-1 rounded hover:bg-[color:var(--color-line)]/40">
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="p-4">{children}</div>
      </div>
    </div>
  );
}
