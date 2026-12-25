"use client";
import Link from "next/link";
import Image from "next/image";
import { useCallback, useEffect, useRef, useState } from "react";
import { FolderOpen, Search, Pencil, Trash2 } from "lucide-react";
import { MotionRows } from "@/components/motion/feedback";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { blankDraft, editDraft, hasShareDraft, restoreDraft, serializeDraft, type ShareDraft } from "@/lib/share-draft";
import type { Share } from "@/lib/server/shares";
import { SHARE_KINDS as kinds, shareLabels } from "@/lib/share-kinds";
import { ShareComposer, icons } from "./share-composer";
import { ShareGroups } from "./share-groups";
import { useBatchTrash } from "./use-batch-trash";
import { useInitialLoad } from "./use-initial-load";
import { StudioHeading } from "./studio-heading";
import { FilterSelect } from "./filter-select";

const storageKey="moon.shareDraft";
function localTime(iso:string) {
  const date=new Date(iso);
  return new Date(date.getTime()-date.getTimezoneOffset()*60000).toISOString().slice(0,16);
}

export function MediaContent({quick=false,onPublished,onBusy}:{
  quick?:boolean;onPublished?:(notice:string)=>void;onBusy?:(busy:boolean)=>void;
}) {
  const initialKind=quick?"text":"image";
  const [draft,setDraft]=useState(()=>blankDraft(initialKind));
  const beforeEdit=useRef<ShareDraft|null>(null);
  const [editing,setEditing]=useState<Share|null>(null);
  const [restored,setRestored]=useState(false);
  const [notice,setNotice]=useState("");
  const [storageError,setStorageError]=useState(false);
  const [busy,setBusy]=useState(false);
  const [shares,setShares]=useState<Share[]>([]);
  const [now,setNow]=useState("");
  const [manageGroups,setManageGroups]=useState(false);
  const [scope,setScope]=useState("");
  const [search,setSearch]=useState("");
  const editor=useRef<HTMLDivElement>(null);

  const restore=useCallback(async()=>{
    try {
      const raw=localStorage.getItem(storageKey);
      if(raw)setDraft(restoreDraft(raw,initialKind));
    } catch {setStorageError(true)}
    setRestored(true);
  },[initialKind]);
  useInitialLoad(restore);
  useEffect(()=>{
    if(!restored || editing || storageError)return;
    try{
      if(hasShareDraft(draft))localStorage.setItem(storageKey,serializeDraft(draft));
      else localStorage.removeItem(storageKey);
    }catch{queueMicrotask(()=>setStorageError(true))}
  },[restored,editing,draft,storageError]);

  const [listError, setListError] = useState("");
  const [loading, setLoading] = useState(true);
  const [removing, setRemoving] = useState("");
  const [pendingDelete, setPendingDelete] = useState<Share | null>(null);
  const request = useRef(0);
  const load = useCallback(async () => {
    const id = ++request.current;
    try {
      const res = await fetch("/api/shares?manage=1", { cache: "no-store" });
      if (!res.ok) throw new Error();
      const data = await res.json();
      if (id === request.current) {
        setShares(data.shares);
        setNow(data.now);
        setListError("");
      }
    } catch {
      if (id === request.current) setListError("分享列表加载失败，请重试");
    } finally {
      if (id === request.current) setLoading(false);
    }
  }, []);

  // 快速分享只在需要已有歌单、网络集分组或游戏平台时取一次列表。
  const needsGroups = !quick || ["music","link","game"].includes(draft.kind);
  const loadIfNeeded=useCallback(async()=>{
    if(needsGroups && loading)await load();
  },[needsGroups,loading,load]);
  useInitialLoad(loadIfNeeded);
  const visible=quick?[]:shares.filter(s=>(!scope || (scope==="scheduled"?s.createdAt>now:s.kind===scope)) &&
    [s.title,s.text,s.detail,s.attributes?.category,s.attributes?.platform,s.url].join(" ").toLowerCase().includes(search.trim().toLowerCase()));
  const next=quick?undefined:shares.filter(s=>s.createdAt>now).at(-1);
  useEffect(()=>{
    if(!next)return;
    const timer=setTimeout(()=>void load(),Math.min(2147483647,Math.max(Date.parse(next.createdAt)-Date.parse(now)+500,1000)));
    return ()=>clearTimeout(timer);
  },[next,load,now]);
  useEffect(()=>{
    if(loading||quick)return;
    document.getElementById(location.hash.slice(1))?.scrollIntoView({block:"center"});
  },[loading,quick]);
  const batch = useBatchTrash("share", visible.filter(s => s.id !== editing?.id).map(s => s.id),
    deleted => {
      setShares(prev => prev.filter(s => !deleted.has(s.id)));
      setListError("");
    }, busy || loading || !!removing);

  function startEdit(share: Share) {
    beforeEdit.current=draft;
    setEditing(share);
    setDraft(editDraft(share,share.createdAt>now ? localTime(share.createdAt) : ""));
    setNotice("");
    requestAnimationFrame(()=>{
      editor.current?.scrollIntoView({block:"start"});
      editor.current?.querySelector("textarea")?.focus({preventScroll:true});
    });
  }

  function finish(message: string) {
    setDraft(beforeEdit.current ?? blankDraft(initialKind));
    beforeEdit.current=null;
    setEditing(null);
    if(!quick)setNotice(message);
    if(!message)return;
    if(quick){
      setLoading(true);
      onPublished?.(message);
    }
    else void load();
  }

  const remove = async (s: Share) => {
    setPendingDelete(null);
    setRemoving(s.id);
    setListError("");
    try {
      const res = await fetch(`/api/shares?id=${encodeURIComponent(s.id)}`, { method: "DELETE" });
      if (!res.ok) throw new Error();
      setShares(prev => prev.filter(item => item.id !== s.id));
    } catch {
      setListError("删除失败，刷新列表后可再次尝试");
    } finally {
      setRemoving("");
    }
  };

  return (
    <div className="space-y-6 share-studio">
      {!quick && <StudioHeading title={editing?"编辑分享":"分享管理"} />}

      <div className="scroll-mt-24" ref={editor} onChange={()=>setNotice("")}>
        <ShareComposer key={editing?.id ?? "new"} quick={quick} editing={editing}
          shares={shares} draft={draft} setDraft={setDraft} notice={notice}
          locked={!restored || batch.busy || !!removing} canSchedule={!editing || editing.createdAt>now}
          onBusy={value=>{setBusy(value);onBusy?.(value)}} onDone={finish}/>
        {quick && listError && needsGroups && <p role="alert">未能读取已有分组。<button className="ui-text-action" onClick={load}>重试</button></p>}
        {storageError&&<p className="mt-2 font-bold text-danger" role="alert">无法保存本机草稿，请在离开前复制内容。</p>}
      </div>
      {!quick && <section id="share-archive" className="scroll-mt-24">
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
          <h2 className="flex items-center gap-3 font-display text-3xl font-black">
            <span className="marker-title">分享列表</span><span className="studio-count">{visible.length}</span>
          </h2>
          <div className="flex flex-wrap gap-3">
            {!editing && !batch.active && <button type="button" className="studio-action group-toggle" aria-expanded={manageGroups} onClick={()=>setManageGroups(!manageGroups)}><FolderOpen size={18}/>分组管理</button>}
            {!!shares.length && (batch.active ? batch.toolbar : batch.trigger)}
          </div>
        </div>
        {manageGroups && !editing && !batch.active && <ShareGroups shares={shares} onSaved={async (group, name, nextName)=>{
          const key = group==="game" ? "platform" : "category";
          setDraft(prev=>{
            const source=prev.sources[group];
            if(!source || source.fields[key]!==name)return prev;
            return {...prev,sources:{...prev.sources,[group]:{...source,fields:{...source.fields,[key]:nextName}}}};
          });
          await load();
        }} />}
        <div className="index-filters mb-6 flex flex-wrap gap-3">
          <label className="article-query"><Search size={20}/><input type="search" value={search} onChange={e=>setSearch(e.target.value)} placeholder="搜索已写的分享" aria-label="搜索已写的分享"/></label>
          <FilterSelect label="分享筛选" value={scope} onChange={setScope}
            options={[{value:"",label:"全部分享"},{value:"scheduled",label:"待发布"},...kinds.map(k=>({value:k,label:shareLabels[k]}))]}/>
        </div>
        {listError && <p role="alert">{listError} <button className="ui-text-action" disabled={loading} onClick={() => setLoading(true)}>刷新列表</button></p>}
        {loading && <p role="status">正在加载分享…</p>}
        {!listError && !loading && !shares.length && <p>还没有分享。发布后可以在这里管理。</p>}
        {!listError && !loading && !!shares.length && !visible.length && <p role="status">没有匹配的分享<button className="ml-4 ui-text-action" onClick={()=>{setScope("");setSearch("")}}>清除筛选</button></p>}
        <MotionRows as="ul" className="archive-grid grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {visible.map((s) => {
            const Icon = icons[s.kind];
            return (
              <li key={s.id} id={"share-"+s.id} data-kind={s.kind} data-editing={editing?.id === s.id || undefined} className="flex min-w-0 flex-col gap-3 bg-surface p-4">
                <div className="archive-head">
                  <Icon size={17} />
                  <strong>{shareLabels[s.kind]}</strong>
                  {s.attributes?.pinned&&<b>置顶</b>}
                  <div className="archive-date ml-auto"><time dateTime={s.createdAt} className={s.createdAt>now?"bg-onyx text-accent p-1":"text-ink-soft"}>{s.createdAt>now?"定时 "+localTime(s.createdAt).replace("T"," "):localTime(s.createdAt).slice(0,10)}</time></div>
                </div>
                <div className="archive-foot">
                  {batch.active ? (
                    <label className="ml-auto flex cursor-pointer items-center gap-2 py-2 font-bold">
                      {editing?.id === s.id ? "编辑中" : "选择"}
                      {batch.checkbox(s.id, s.title || s.text || s.url, editing?.id === s.id)}
                    </label>
                  ) : <div className="archive-actions">
                    <Link className="ui-text-action font-bold" href={"/studio/interactions?topic="+encodeURIComponent("share:"+s.id)}>互动记录</Link>
                    <button disabled={busy || loading || !!removing || !!editing} aria-label="编辑分享"
                      onClick={() => startEdit(s)}
                      className="inline-flex items-center gap-1 bg-accent px-3 py-2 font-bold text-onyx hover:bg-onyx hover:text-accent disabled:opacity-50">
                      <Pencil size={15} />{editing?.id === s.id ? "编辑中" : "编辑"}
                    </button>
                    <button disabled={busy || loading || !!removing || editing?.id === s.id} aria-label="删除分享" onClick={() => setPendingDelete(s)} className="p-2 hover:bg-paper hover:text-danger disabled:opacity-40">
                      <Trash2 size={17} />
                    </button>
                  </div>}
                </div>
                {(s.attributes?.cover || (["image","movie","game"].includes(s.kind) && s.url)) && (
                  <Image unoptimized width={640} height={360} loading="lazy" src={s.attributes?.cover||s.url} alt="" className="h-36 w-full object-cover" />
                )}
                {s.title && <strong className="line-clamp-2 [overflow-wrap:anywhere]">{s.title}</strong>}
                {(s.text || !s.title) && <p className="line-clamp-3 [overflow-wrap:anywhere]">{s.text || s.url}</p>}
              </li>
            );
          })}
        </MotionRows>
      </section>}
      <ConfirmDialog open={!!pendingDelete} title="删除分享" confirmText="移入回收站"
        description={pendingDelete ? `「${(pendingDelete.title || pendingDelete.text).slice(0, 45)}」及相关讨论将一起移入回收站。` : ""}
        onCancel={() => setPendingDelete(null)}
        onConfirm={() => { if (pendingDelete) void remove(pendingDelete); }} />
    </div>
  );
}
