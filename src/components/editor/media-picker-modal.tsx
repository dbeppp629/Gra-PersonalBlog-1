/**
 * 编辑器媒体选择弹窗：从媒体库选图（单图 / 图集 / 封面），或插入歌单里的歌曲
 */
"use client";

import { useEffect, useState } from "react";
import { X } from "lucide-react";
import { escapeHtmlAttribute } from "@/lib/utils";
import { neteaseEmbedUrl, parseKugouUrl } from "@/lib/media-links";
import type { MediaItem } from "@/lib/server/media";
import type { Share } from "@/lib/server/shares";

export type PickerMode = "images" | "music";

const pill = "rounded-full px-5 py-2 text-base font-black disabled:opacity-40";

export function MediaPickerModal({
  mode,
  onInsertHtml,
  onSetCover,
  onClose,
}: {
  mode: PickerMode;
  onInsertHtml: (html: string) => void;
  onSetCover: (url: string) => void;
  onClose: () => void;
}) {
  const [images, setImages] = useState<MediaItem[]>([]);
  const [tracks, setTracks] = useState<Share[]>([]);
  const [selected, setSelected] = useState<string[]>([]);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    const url = mode === "images" ? "/api/media?kind=image"     : "/api/shares?kind=music";
    void fetch(url, { cache: "no-store" })
      .then((r) => r.json())
          .then((d) => (mode === "images" ? setImages(d.items ?? []) : setTracks(d.shares ?? [])))
      .finally(() => setLoaded(true));
  }, [mode]);

  const chosen = images.filter((m) => selected.includes(m.id));
  const imgTag = (m: MediaItem) =>
    `<img src="${escapeHtmlAttribute(m.url)}" alt="${escapeHtmlAttribute(m.caption || m.originalName)}" />`;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[var(--color-onyx)]/60 p-4">
      <div className="ui-panel w-full max-w-3xl border-4 border-[var(--color-ink)] bg-[var(--color-paper)] shadow-2xl">
        <div className="flex items-center justify-between border-b-4 border-[var(--color-ink)] px-5 py-3">
          <h4 className="font-display text-3xl font-black">
            <span className="marker-title">{mode === "images" ? "从媒体库选图" : "插入歌曲"}</span>
          </h4>
          <button onClick={onClose} aria-label="关闭">
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="max-h-[60vh] overflow-y-auto p-5">
          {loaded && mode === "images" && images.length === 0 && (
            <p className="py-8 text-lg">媒体库里还没有图片，先在“媒体库”上传，或直接用“插入图片”。</p>
          )}
          {loaded && mode === "music" && tracks.length === 0 && (
            <p className="py-8 text-lg">歌单还是空的，请先在“关于我”的分享里添加歌曲。</p>
          )}

          {mode === "images" && (
            <div className="grid grid-cols-3 gap-3 sm:grid-cols-4">
              {images.map((m) => {
                const on = selected.includes(m.id);
                return (
                  <button
                    key={m.id}
                    onClick={() => setSelected(on ? selected.filter((i) => i !== m.id) : [...selected, m.id])}
                    className={`mag-link relative aspect-square overflow-hidden ${on ? "outline outline-4 outline-[var(--color-primary)]" : ""}`}
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={m.url} alt="" className="h-full w-full object-cover" />
                    {on && (
                      <span className="absolute right-1 top-1 rounded-full bg-[var(--color-primary)] px-2 text-sm font-black text-primary-contrast">
                        {selected.indexOf(m.id) + 1}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          )}

          {mode === "music" && (
            <ul className="space-y-2">
              {tracks.map((t) => (
                <li key={t.id}>
                  <button
                    onClick={() => {
                      const link = parseKugouUrl(t.url);
                      onInsertHtml(link
                        ? `<p><a href="${escapeHtmlAttribute(link)}" target="_blank" rel="noopener noreferrer">在酷狗音乐收听《${escapeHtmlAttribute(t.title)}》</a></p>`
                        : `<iframe src="${neteaseEmbedUrl(t.url)}" width="100%" height="86" frameborder="0" loading="lazy"></iframe>`
                      );
                    }}
                    className="mag-link flex w-full items-baseline justify-between gap-4 bg-[color:var(--color-line)]/15 px-4 py-3 text-left hover:bg-[var(--color-accent)]"
                  >
                    <span className="truncate font-display text-2xl font-black">{t.title}</span>
                    <span className="shrink-0 text-xs">{parseKugouUrl(t.url) ? "酷狗外链" : "网易云"}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>

        {mode === "images" && (
          <div className="flex flex-wrap gap-3 border-t-4 border-[var(--color-ink)] px-5 py-4">
            <button
              className={`${pill} bg-[var(--color-accent)] text-[var(--color-onyx)]`}
              disabled={chosen.length === 0}
              onClick={() => onInsertHtml(chosen.map(imgTag).join(""))}
            >
              插入所选
            </button>
            <button
              className={`${pill} bg-[var(--color-onyx)] text-[var(--color-accent)]`}
              disabled={chosen.length < 2}
              onClick={() => onInsertHtml(`<div data-gallery="1">${chosen.map(imgTag).join("")}</div><p><br></p>`)}
            >
              组成图集
            </button>
            <button
              className={`${pill} bg-[var(--color-primary)] text-primary-contrast`}
              disabled={chosen.length !== 1}
              onClick={() => onSetCover(chosen[0].url)}
            >
              设为封面
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
