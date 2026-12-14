/**
 * 工作台 · 关于我：发布分享（一句话 + 图片 / 视频 / 歌 / 链接）并管理已发布内容
 */
"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ArrowLeft, Loader2, Trash2 } from "lucide-react";
import type { Share, ShareKind } from "@/lib/server/shares";

const KINDS: [ShareKind, string][] = [
  ["image", "图片"],
  ["video", "本地视频"],
  ["embed", "B站 / YouTube"],
  ["music", "网易云歌曲"],
  ["link", "链接"],
];

const input =
  "w-full border-0 border-b-4 border-[var(--color-ink)] bg-[color:var(--color-line)]/20 px-4 py-3 text-lg outline-none focus:bg-[var(--color-accent)]/40";

export function MediaContent() {
  const [shares, setShares] = useState<Share[]>([]);
  const [kind, setKind] = useState<ShareKind>("image");
  const [text, setText] = useState("");
  const [url, setUrl] = useState("");
  const [title, setTitle] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);

  const load = useCallback(async () => {
    const d = await fetch("/api/shares", { cache: "no-store" }).then((r) => r.json());
    setShares(d.shares ?? []);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const needsFile = kind === "image" || kind === "video";

  const publish = async () => {
    setBusy(true);
    setMsg("");
    try {
      let finalUrl = url;
      if (needsFile) {
        const file = fileRef.current?.files?.[0];
        if (!file) throw new Error("请选择文件");
        const form = new FormData();
        form.append("file", file);
        const up = await fetch("/api/media", { method: "POST", body: form });
        const data = await up.json().catch(() => ({}));
        if (!up.ok) throw new Error(data.error ?? "上传失败");
        finalUrl = data.item.url;
      }
      const res = await fetch("/api/shares", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ kind, text, url: finalUrl, title }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error ?? "发布失败");
      setText("");
      setUrl("");
      setTitle("");
      if (fileRef.current) fileRef.current.value = "";
      await load();
    } catch (e) {
      setMsg(e instanceof Error ? e.message : "发布失败");
    } finally {
      setBusy(false);
    }
  };

  const remove = async (s: Share) => {
    if (!window.confirm("确定删除这条分享？")) return;
    await fetch(`/api/shares?id=${s.id}`, { method: "DELETE" });
    await load();
  };

  return (
    <div className="space-y-12">
      <div>
        <Link
          href="/studio"
          className="mb-6 inline-flex items-center gap-1 text-base font-bold text-[color:var(--color-ink-soft)]/70 transition-colors hover:text-[var(--color-primary)]"
        >
          <ArrowLeft className="h-4 w-4" />
          返回工作台
        </Link>
        <h1 className="font-display text-6xl font-black leading-none lg:text-8xl">
          <span className="marker-title">关于我</span>
        </h1>
      </div>

      <section className="border-t-[6px] border-[var(--color-ink)] pt-6">
        <h2 className="mb-6 font-display text-4xl font-black">发一条分享</h2>
        <textarea
          value={text}
          onChange={(e) => setText(e.target.value)}
          rows={2}
          maxLength={300}
          placeholder="一句话……"
          className={`${input} font-serif text-2xl`}
        />

        <div className="my-6 flex flex-wrap gap-3">
          {KINDS.map(([k, label]) => (
            <button
              key={k}
              onClick={() => setKind(k)}
              className={`rounded-full px-6 py-2 text-lg font-black ${
                kind === k ? "bg-[var(--color-onyx)] text-[var(--color-accent)]" : "bg-[color:var(--color-line)]/30"
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="space-y-4">
          {needsFile && (
            <input
              key={kind}
              ref={fileRef}
              type="file"
              accept={kind === "image" ? "image/jpeg,image/png,image/webp,image/gif" : "video/mp4,video/webm"}
              className="block text-lg"
            />
          )}
          {kind === "embed" && (
            <input className={input} value={url} onChange={(e) => setUrl(e.target.value)} placeholder="B 站或 YouTube 视频链接" />
          )}
          {kind === "music" && (
            <>
              <input className={input} value={url} onChange={(e) => setUrl(e.target.value)} placeholder="网易云歌曲链接或歌曲 ID" />
              <input className={input} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="歌名 · 歌手" />
            </>
          )}
          {kind === "link" && (
            <>
              <input className={input} value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://…" />
              <input className={input} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="链接标题（可选）" />
            </>
          )}
        </div>

        {msg && <p className="mt-4 bg-[var(--color-primary)] px-4 py-3 text-base font-black text-white">{msg}</p>}

        <button
          onClick={() => void publish()}
          disabled={busy}
          className="mt-6 inline-flex items-center gap-2 rounded-full bg-[var(--color-accent)] px-8 py-3 text-lg font-black text-[var(--color-onyx)] disabled:opacity-50"
        >
          {busy && <Loader2 className="h-5 w-5 animate-spin" />}发布
        </button>
        <p className="mt-3 text-base">图片 ≤ 15MB，视频 ≤ 200MB。已发布的内容会出现在“关于我”页。</p>
      </section>

      <section className="border-t-[6px] border-[var(--color-ink)] pt-6">
        <h2 className="mb-6 font-display text-4xl font-black">已发布（{shares.length}）</h2>
        <ul className="divide-y-2 divide-[color:var(--color-line)]">
          {shares.map((s) => (
            <li key={s.id} className="flex items-center gap-4 py-4">
              <span className="w-24 shrink-0 rounded-full bg-[var(--color-onyx)] px-3 py-1 text-center text-base font-black text-[var(--color-accent)]">
                {KINDS.find(([k]) => k === s.kind)?.[1]}
              </span>
              <span className="min-w-0 flex-1 truncate text-lg">{s.text || s.title}</span>
              <button aria-label="删除" onClick={() => void remove(s)}>
                <Trash2 className="h-5 w-5" />
              </button>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
