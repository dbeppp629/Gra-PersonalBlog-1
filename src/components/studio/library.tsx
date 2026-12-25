"use client";

import Image from "next/image";
import { useRouter } from "next/navigation";
import { useEffect, useEffectEvent, useRef, useState, useTransition } from "react";
import { Upload, Trash2, Search } from "lucide-react";
import type { LibraryItem, MediaItem } from "@/lib/server/media";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { StudioHeading } from "./studio-heading";

const labels = { all: "全部", image: "图片", video: "视频", audio: "音频", unused: "未引用" };

function size(bytes: number) {
  if (bytes < 1024) return bytes + " B";
  return bytes < 1048576 ? Math.ceil(bytes / 1024) + " KB" : (bytes / 1048576).toFixed(1) + " MB";
}

function Preview({ item }: { item: MediaItem }) {
  const style = "aspect-video w-full rounded-xl bg-black/5 object-contain";
  if (item.kind === "video") return <video className={style} controls preload="none" src={item.url} />;
  if (item.kind === "audio") return <div className={style + " grid place-items-center"}><audio controls preload="none" className="w-full min-w-0" src={item.url} /></div>;
  return <Image unoptimized className={style} width={400} height={225} src={item.url} alt={item.caption || item.originalName} />;
}

export function Library({ items }: { items: LibraryItem[] }) {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [filter, setFilter] = useState("all");
  const [query, setQuery] = useState("");
  const [chosen, setChosen] = useState<string[]>([]);
  const [pending, setPending] = useState<LibraryItem[]>([]);
  const [notice, setNotice] = useState("");
  const [working, setWorking] = useState(false);
  const [refreshing, startTransition] = useTransition();
  const busy = working || refreshing;
  const visible = items.filter(item =>
    (filter === "all" || filter === item.kind || (filter === "unused" && !item.references.length)) &&
    [item.originalName, item.caption, item.filename].some(value => value.toLowerCase().includes(query.trim().toLowerCase()))
  );
  const unused = visible.filter(item => !item.references.length);
  const selected = unused.filter(item => chosen.includes(item.id));

  const [dragging, setDragging] = useState(false);
  const transfer = useEffectEvent((files: File[]) => {
    if (!busy && !pending.length && files.length) void run(files);
  });

  useEffect(() => {
    const over = (event: DragEvent) => {
      if (!event.dataTransfer?.types.includes("Files")) return;
      event.preventDefault();
      event.dataTransfer.dropEffect = "copy";
      setDragging(true);
    };
    const leave = (event: DragEvent) => {
      if (!event.relatedTarget) setDragging(false);
    };
    const drop = (event: DragEvent) => {
      setDragging(false);
      if (!event.dataTransfer?.types.includes("Files")) return;
      event.preventDefault();
      transfer(Array.from(event.dataTransfer.files));
    };
    const paste = (event: ClipboardEvent) => {
      if (event.defaultPrevented || !event.clipboardData) return;
      const images = Array.from(event.clipboardData.files).filter(file => file.type.startsWith("image/"));
      if (!images.length) return;
      event.preventDefault();
      transfer(images);
    };
    window.addEventListener("dragover", over);
    window.addEventListener("dragleave", leave);
    window.addEventListener("drop", drop);
    window.addEventListener("paste", paste);
    return () => {
      window.removeEventListener("dragover", over);
      window.removeEventListener("dragleave", leave);
      window.removeEventListener("drop", drop);
      window.removeEventListener("paste", paste);
    };
  }, []);

  async function run(files: (File | LibraryItem)[]) {
    setPending([]);
    setWorking(true);
    const errors: string[] = [];
    let done = 0;
    for (const file of files) {
      const uploading = file instanceof File;
      const name = uploading ? file.name : file.originalName;
      setNotice((uploading ? "上传" : "删除") + " " + (done + 1) + " / " + files.length);
      try {
        const body = new FormData();
        if (uploading) body.append("file", file);
        const result = uploading
          ? await fetch("/api/media", { method: "POST", body })
          : await fetch("/api/media/" + file.id, { method: "DELETE" });
        if (!result.ok) throw new Error((await result.json()).error || "操作失败");
      } catch (error) {
        errors.push(name + " · " + (error instanceof Error ? error.message : "操作失败"));
      }
      done++;
    }
    setNotice("完成 " + (done - errors.length) + " / " + done + (errors.length ? "，失败 " + errors.length + " 项。 " + errors.slice(0, 3).join(" · ") : ""));
    setChosen([]);
    if (files[0] instanceof File) { setQuery(""); setFilter("all"); }
    startTransition(() => router.refresh());
    setWorking(false);
  }

  return (
    <section className="library-desk mx-auto max-w-6xl">
      {dragging && !busy && !pending.length && (
        <div className="fixed inset-0 z-[100] pointer-events-none grid place-items-center bg-onyx/60">
          <strong className="bg-accent text-onyx px-8 py-5 font-display text-3xl shadow-[6px_6px_var(--color-onyx)]">松开上传素材</strong>
        </div>
      )}
      <StudioHeading title="素材库" count={items.length}>
        <div className="flex flex-wrap items-center gap-4 font-bold">
          <span>已用 {size(items.reduce((n, item) => n + item.size, 0))}</span>
          <input hidden ref={input} type="file" multiple accept="image/jpeg,image/png,image/gif,image/webp,video/mp4,video/webm,audio/mpeg,audio/mp4,audio/ogg,audio/wav"
            onChange={event => {
              const files = Array.from(event.target.files ?? []);
              event.target.value = "";
              if (files.length) void run(files);
            }} />
          <button disabled={busy} title="拖放文件或粘贴图片" className="studio-action studio-action-primary" onClick={() => input.current?.click()}>
            <Upload size={18} />上传素材
          </button>
        </div>
      </StudioHeading>
      <div className="library-tools">
        <div className="library-filters" role="group" aria-label="素材分类">
          {Object.entries(labels).map(([key, label]) => (
            <button key={key} aria-pressed={filter === key} onClick={() => { setFilter(key); setChosen([]); }}>
              {label}
            </button>
          ))}
        </div>
        <label className="article-query">
          <Search aria-hidden="true" />
          <input type="search" aria-label="搜索素材" placeholder="搜索文件名或说明" value={query}
            onChange={e => { setQuery(e.target.value); setChosen([]); }} />
        </label>
      </div>
      <div className="library-batch">
        <button disabled={busy || !unused.length} aria-pressed={selected.length > 0 && selected.length === unused.length} className="library-select disabled:opacity-50" onClick={() => setChosen(selected.length === unused.length ? [] : unused.map(i => i.id))}>
          {selected.length && selected.length === unused.length ? "取消全选" : "全选未引用素材（" + unused.length + "）"}
        </button>
        {!!selected.length && <button disabled={busy} className="text-danger" onClick={() => setPending(selected)}>删除所选 · {selected.length}</button>}
        <span role="status" className="break-all">{notice}</span>
      </div>
      {!visible.length && <p className="py-10">{items.length ? "没有匹配的素材" : "还没有素材，上传图片、视频或音频开始使用。"}</p>}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {visible.map(item => (
          <article key={item.id} className="asset-card" data-selected={chosen.includes(item.id)}>
            <div className="asset-frame"><Preview item={item} /></div>
            <div className="asset-name flex items-center gap-2">
              {!item.references.length && <input type="checkbox" disabled={busy} aria-label={"选择 " + item.originalName} checked={chosen.includes(item.id)}
                onChange={e => setChosen(e.target.checked ? [...chosen, item.id] : chosen.filter(id => id !== item.id))} />}
              <a className="truncate font-bold ui-text-action" title={item.originalName} href={item.url} target="_blank" rel="noreferrer">{item.originalName}</a>
              {!item.references.length && <button disabled={busy} aria-label={"删除 " + item.originalName} className="ml-auto p-1 hover:text-danger" onClick={() => setPending([item])}><Trash2 size={17} /></button>}
            </div>
            <div className="asset-meta flex flex-wrap justify-between gap-2 text-sm">
              <span>{labels[item.kind]} · {size(item.size)}</span>
              <button className="font-bold ui-text-action" onClick={async () => {
                try { await navigator.clipboard.writeText(location.origin + item.url); setNotice("已复制素材链接"); }
                catch { setNotice("复制失败，请打开文件复制地址"); }
              }}>复制链接</button>
            </div>
            {item.references.length ? <details className="asset-status">
              <summary className="cursor-pointer font-bold">{item.references.length} 处引用</summary>
              {item.references.map((ref, i) => <p className="mt-1 break-all" key={i}>{ref.deleted && "回收站 · "}{ref.kind} · {ref.title}</p>)}
            </details> : <p className="asset-status">未引用</p>}
          </article>
        ))}
      </div>
      <ConfirmDialog open={!!pending.length} title="永久删除素材？" confirmText="永久删除"
        description={`将删除 ${pending.length} 个文件（${size(pending.reduce((n, i) => n + i.size, 0))}）。外部链接和未保存的编辑内容无法检测，删除后不可恢复。`}
        onCancel={() => setPending([])} onConfirm={() => void run(pending)} />
    </section>
  );
}

export function LibraryPicker({ kind, onPick,label="从素材库选择" }: { label?:string;kind: string; onPick: (url: string) => void }) {
  const [items, setItems] = useState<MediaItem[]>();
  const [error, setError] = useState(false);
  return <details className="w-full" onToggle={async e => {
    if (!e.currentTarget.open) return;
    setItems(undefined);
    setError(false);
    try {
      const response = await fetch("/api/media?kind=" + kind);
      if (!response.ok) throw Error();
      setItems((await response.json()).items);
    } catch { setError(true); }
  }}>
    <summary className="cursor-pointer text-center text-sm font-bold">{label}</summary>
    <div className="mt-2 grid max-h-64 grid-cols-2 gap-2 overflow-y-auto">
      {!items?.length && <span className="col-span-2 text-center">{error ? "加载失败，请重新展开" : items ? "暂无此类素材" : "加载中…"}</span>}
      {items?.map(item => <div key={item.id} className="min-w-0">
        <Preview item={item} />
        <button type="button" className="w-full truncate py-2 text-sm font-bold ui-text-action" onClick={e => {
          onPick(item.url);
          e.currentTarget.closest("details")?.removeAttribute("open");
        }}>选用 · {item.originalName}</button>
      </div>)}
    </div>
  </details>;
}
