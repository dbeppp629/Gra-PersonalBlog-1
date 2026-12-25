/**
 * 消息列表（Client Component）
 * - 按时间倒序展示全站评论
 * - 支持博主直接回复指定留言与删除讨论
 */
"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { StudioHeading } from "./studio-heading";
import { useRouter } from "next/navigation";
import { Heart, Pin, PinOff, Reply, Trash2, Search, UserRound, X } from "lucide-react";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import {classifyMessages,messageLink} from "@/lib/message-links";
import type { StudioComment as ManagedComment } from "@/lib/server/articles-server";


/** 格式化完整时间：YYYY/MM/DD HH:mm */
function formatDateTime(iso: string): string {
  return new Date(iso).toLocaleString("zh-CN", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
}

type Topic = {id:string;title:string};
const sourceOf=(id:string)=>id.startsWith("share:")?"share":"article";

export function MessagesContent({maxLength}:{maxLength:number}) {
  const router = useRouter();
  const [reviews,setReviews]=useState<{id:string;nickname:string;content:string;title:string;topic:string;source:string}[]>([]);
  const [feedback,setFeedback]=useState("");
  const [batch,setBatch]=useState<{ids:string[];action:"approve"|"reject"}>();
  const loadId=useRef(0);
  const [unread,setUnread]=useState<string[]>([]);
  const [until,setUntil]=useState("");
  const [loadError,setLoadError]=useState(false);
  const [dismissed,setDismissed]=useState<string[]>([]);
  const initialTopic=useRef(true);
  const [pins,setPins]=useState<string[]>([]);
  const [popular,setPopular]=useState(false);
  const [working,setWorking]=useState(false);
  const [mode,setMode]=useState("all");
  const [search,setSearch]=useState("");
  const [selected,setSelected]=useState<Topic|null>(null);
  const [open,setOpen]=useState(false);
  const [hits,setHits]=useState<{term:string;topics:Topic[];error?:boolean}>();
  const field=useRef<HTMLInputElement>(null);
  const term=search.trim().normalize("NFKC");
  const expanded=open && !!term;
  useEffect(()=>{
    if(!expanded)return;
    const abort=new AbortController();
    const timer=setTimeout(async()=>{
      try{
        const res=await fetch("/api/comments/manage?q="+encodeURIComponent(term),{signal:abort.signal,cache:"no-store"});
        if(!res.ok)throw Error();
        const data=await res.json();
        if(!abort.signal.aborted)setHits({term,topics:data.topics});
      }catch{
        if(!abort.signal.aborted)setHits({term,topics:[],error:true});
      }
    },180);
    return ()=>{clearTimeout(timer);abort.abort()};
  },[term,expanded]);
  const [source,setSource]=useState("");
  const [comments, setComments] = useState<ManagedComment[]>([]);
  const [loading, setLoading] = useState(true);
  /** 当前展开回复框的评论 */
  const [replyTo, setReplyTo] = useState<ManagedComment | null>(null);
  const [replyContent, setReplyContent] = useState("");
  const [replyError, setReplyError] = useState("");
  const [sending, setSending] = useState(false);
  /** 等待确认删除的评论 */
  const [pendingDelete, setPendingDelete] = useState<ManagedComment | null>(
    null
  );

  /** 加载全站评论 */
  const loadComments = useCallback(() => {
    const id=++loadId.current;
    return fetch("/api/comments/manage", { cache: "no-store" })
      .then((res) => {if(!res.ok)throw Error();return res.json()})
      .then((data) => {
        if(id!==loadId.current)return;
        setPins(data.pins??[]);
        const topic=new URLSearchParams(location.search).get("topic");
        if(topic&&initialTopic.current){
          initialTopic.current=false;
          setSelected({id:topic,title:data.comments.find((c:ManagedComment)=>c.articleSlug===topic)?.articleTitle??topic});
        }
        setDismissed(data?.dismissed??[]);
        setReviews(data?.reviews??[]);
        setUnread(data.unreadIds);
        setUntil(data.until);
        setLoadError(false);
        setComments(Array.isArray(data?.comments) ? data.comments : []);
      })
      .catch(() => {if(id===loadId.current)setLoadError(true)})
      .finally(() => {if(id===loadId.current)setLoading(false)});
  }, []);



  useEffect(() => {
    const params=new URLSearchParams(location.search);
    const filter=params.get("filter");
    const timer=window.setTimeout(()=>{
      if(filter&&["unread","pending","review","answered","dismissed"].includes(filter))setMode(filter);
      const origin=params.get("source");
      if(origin==="article"||origin==="share")setSource(origin);
      setPopular(params.get("sort")==="likes");
      const topic=params.get("topic");
      if(topic)setSource(topic.startsWith("share:")?"share":"article");
    },0);
    loadComments();
    // 页面重新获得焦点时刷新（例如从文章页返回）
    window.addEventListener("focus", loadComments);
    return () => {clearTimeout(timer);window.removeEventListener("focus", loadComments)};
  }, [loadComments]);

  /** 评论 id → 昵称，用于展示“回复 @某人” */
  const nicknameById = useMemo(
    () => new Map(comments.map((comment) => [comment.id, comment.nickname])),
    [comments]
  );

  /** 打开回复框 */
  const startReply = (comment: ManagedComment) => {
    setReplyTo(comment);
    setReplyContent("");
    setReplyError("");
  };

  /** 取消回复 */
  const cancelReply = () => {
    setReplyTo(null);
    setReplyContent("");
    setReplyError("");
  };

  /** 提交博主回复 */
  const handleReply = async () => {
    if (!replyTo || sending || working) return;
    setFeedback("");
    const content = replyContent.trim();
    if (!content) {
      setReplyError("请输入回复内容");
      return;
    }

    setSending(true);
    setReplyError("");
    try {
      const res = await fetch("/api/comments/manage", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          articleSlug: replyTo.articleSlug,
          parentId: replyTo.id,
          content,
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        setReplyError(data?.error ?? "回复失败，请重试");
        return;
      }
      cancelReply();
      loadComments();
      // 刷新服务端布局中的消息角标
      router.refresh();
    } catch {
      setReplyError("网络错误，请稍后重试");
    } finally {
      setSending(false);
    }
  };

  /** 删除评论（其下的回复会一并删除） */
  const handleDelete = async () => {
    const target = pendingDelete;
    setPendingDelete(null);
    if (!target || working) return;
    setFeedback("");
    setWorking(true);
    try {
      const res = await fetch(
        `/api/comments/manage?id=${encodeURIComponent(target.id)}`,
        { method: "DELETE" }
      );
      if (!res.ok) {
        setFeedback("删除失败，请刷新后重试");
        return;
      }
      loadComments();
      // 刷新服务端布局中的消息角标
      router.refresh();
    } catch {
      setFeedback("网络错误，删除失败");
    } finally {setWorking(false)}
  };

  useEffect(()=>{
    if(!loading&&location.hash.startsWith("#message-"))document.getElementById(location.hash.slice(1))?.scrollIntoView({block:"center"});
  },[loading]);
  async function moderate(ids:string[],action:string){
    if(working||!ids.length)return;
    setFeedback("");
    setWorking(true);
    let failed=0;
    for(const id of ids){
      const response=await fetch("/api/comments/manage",{method:"PATCH",body:JSON.stringify({id,action})}).catch(()=>null);
      if(!response?.ok)failed++;
    }
    await loadComments();
    setWorking(false);
    router.refresh();
    if(failed)setFeedback(failed+" 条操作失败，请核对最新状态");
  }
  const {answered,pending,ignored}=useMemo(()=>classifyMessages(comments,dismissed),[comments,dismissed]);
  const unreadSet=useMemo(()=>new Set(unread),[unread]);
  const accepts=(id:string)=>(!source||sourceOf(id)===source)&&(!selected||selected.id===id);
  const results=new Map<string,Topic>();
  const counts=new Map<string,number>();
  const held=new Map<string,number>();
  if(expanded && hits?.term===term){
    for(const topic of hits.topics)results.set(topic.id,topic);
    const words=term.toLowerCase().split(/\s+/);
    function include(id:string,title:string,...fields:(string|undefined)[]){
      const text=[title,...fields].join(" ").normalize("NFKC").toLowerCase();
      if(!results.has(id)&&words.every(word=>text.includes(word)))results.set(id,{id,title});
    }
    for(const c of comments){
      counts.set(c.articleSlug,(counts.get(c.articleSlug)??0)+1);
      include(c.articleSlug,c.articleTitle,c.nickname,c.content,c.quote,c.isAuthor?"博主":"");
    }
    for(const r of reviews){
      held.set(r.topic,(held.get(r.topic)??0)+1);
      include(r.topic,r.title,r.nickname,r.content);
    }
  }
  const topics=[...results.values()].filter(t=>!source||sourceOf(t.id)===source);
  function pick(topic:Topic){
    setSelected(topic);
    setMode(held.has(topic.id)&&(mode==="review"||!counts.has(topic.id))?"review":"all");
    setSearch("");
    setOpen(false);
  }
  const detailLink=(comment:ManagedComment)=>messageLink(comment,{
    filter:mode,source,topic:selected?.id??"",sort:popular?"likes":""
  });
  const scoped=comments.filter(c=>accepts(c.articleSlug));
  const byStatus: Record<string,ManagedComment[]>={
    all:scoped, unread:scoped.filter(c=>unreadSet.has(c.id)),
    pending:pending.filter(c=>accepts(c.articleSlug)),
    answered:scoped.filter(c=>answered.has(c.id)),
    dismissed:scoped.filter(c=>ignored.has(c.id)),
  };
  const visible=byStatus[mode]??[];
  if(popular)visible.sort((a,b)=>b.likes-a.likes);
  const matchingReviews=reviews.filter(r=>accepts(r.topic));
  const resultCount=mode==="review"?matchingReviews.length:visible.length;
  const empty=selected&&!resultCount&&mode==="all"?"这条内容暂无消息":selected||source?"没有符合当前条件的消息":mode==="review"?"没有待审核的留言":"暂无评论消息";
  return (
    <div>
      <StudioHeading title="评论与消息" count={loading ? undefined : resultCount}>
        <div className="inbox-find" role="search"
          onBlur={e=>{if(!e.currentTarget.contains(e.relatedTarget))setOpen(false)}}
          onKeyDown={e=>{if(e.key==="Escape"){field.current?.focus();setOpen(false)}}}>
          <div className="inbox-query">
            <Search size={19}/>
            <input ref={field} type="search" maxLength={100} aria-label="搜索文章、分享或消息" placeholder="搜索文章、分享或消息"
              aria-expanded={expanded} aria-controls="inbox-hits" role="combobox"
              value={search} onFocus={()=>setOpen(true)} onClick={()=>setOpen(true)}
              onChange={e=>{setSearch(e.target.value);setOpen(true)}}
              onKeyDown={e=>{
                if(e.nativeEvent.isComposing)return;
                if(e.key==="Enter"&&expanded&&topics.length===1&&!loading&&!loadError)pick(topics[0]);
                if(e.key==="ArrowDown"&&expanded){e.preventDefault();document.querySelector<HTMLButtonElement>("#inbox-hits button")?.focus()}
              }}/>
          </div>
          <div className="inbox-sources" role="group" aria-label="按来源筛选">
            {[["","全部"],["article","文章"],["share","分享"]].map(([key,name])=>
              <button key={key} aria-pressed={source===key} onClick={()=>{
                setSource(key);setSelected(null);if(term)setOpen(true);
              }}>{name}</button>)}
          </div>
          {expanded&&<div id="inbox-hits" className="inbox-hits" aria-label="搜索结果" role="group">
            {loading||hits?.term!==term?<p>搜索中…</p>:hits.error||loadError?<p>搜索失败，请稍后重试</p>:
              !topics.length?<p>未找到相关文章或分享</p>:topics.map(topic=>{
                const n=counts.get(topic.id)??0;
                const review=held.get(topic.id)??0;
                return <button key={topic.id} onClick={()=>pick(topic)}>
                  <span>{sourceOf(topic.id)==="share"?"分享":"文章"}</span>
                  <strong>{topic.title}</strong>
                  <b data-active={!!(n||review)}>{n?n+" 条消息":review?"":"暂无消息"}{review?" "+review+" 待审核":""}</b>
                </button>
              })}
          </div>}
        </div>
      </StudioHeading>
      {selected&&<button className="inbox-selected" onClick={()=>setSelected(null)} aria-label={"取消筛选 "+selected.title}>
        <span>{selected.title}</span><X size={18}/>
      </button>}

      <div className="inbox-controls">
      <nav className="inbox-tabs" aria-label="消息状态">
        {[["all","全部"],["unread","未读 "+byStatus.unread.length],["pending","待回复 "+byStatus.pending.length],["review","待审核 "+matchingReviews.length],["answered","已回复"],["dismissed","无需回复"]].map(([key,name])=>
          <button key={key} aria-pressed={mode===key} onClick={()=>setMode(key)}>{name}</button>)}
      </nav>
      <div className="flex flex-wrap items-center gap-4">
        {mode!=="review"&&<select aria-label="消息排序" value={popular?"likes":"newest"} onChange={e=>setPopular(e.target.value==="likes")}>
          <option value="newest">最新留言</option><option value="likes">获赞最多</option>
        </select>}
        {!!unread.length && <button className="ui-text-action font-bold" disabled={working} onClick={async()=>{
          setFeedback("");setWorking(true);
          const receipt=await fetch("/api/studio/messages/read",{method:"POST",body:JSON.stringify({until})}).catch(()=>null);
          setWorking(false);
          if(!receipt?.ok)return setFeedback("未能标记已读，请重新尝试");
          loadComments();
          router.refresh();
        }}>{source||selected?"全站标为已读":"全部标为已读"}</button>}
      </div>
      </div>
      {feedback&&<p role="alert" className="mb-4 text-danger font-bold">{feedback}</p>}
      {batch&&<ConfirmDialog open title={batch.action==="approve"?"批量通过留言？":"批量拒绝留言？"}
        description={"将处理当前筛选出的 "+batch.ids.length+" 条留言。"}
        confirmText={batch.action==="approve"?"全部通过":"全部拒绝"}
        onCancel={()=>setBatch(undefined)} onConfirm={()=>{setBatch(undefined);void moderate(batch.ids,batch.action)}}/>}
      {loadError&&<button className="mb-6 font-black" onClick={loadComments}>消息加载失败，点击重试</button>}
      {mode==="review"&&!loading&&!matchingReviews.length && <p role="status">{empty}</p>}
      {mode==="review"&&!!matchingReviews.length && <section className="mb-6 bg-onyx text-mist p-6"><h2 className="text-accent text-2xl font-bold">待审核 {matchingReviews.length}</h2>
        {matchingReviews.length>1&&<div className="flex gap-5 mt-3 text-accent">
          <button disabled={working} onClick={()=>setBatch({ids:matchingReviews.map(r=>r.id),action:"approve"})}>全部通过</button>
          <button disabled={working} onClick={()=>setBatch({ids:matchingReviews.map(r=>r.id),action:"reject"})}>全部拒绝</button>
        </div>}
        {matchingReviews.map(r=><div key={r.id} className="review-message"><strong>{r.nickname} · {r.title}</strong><p>{r.content}</p>
        {[["approve","通过"],["reject","拒绝"],["block","拒绝并限制一天"]].map(([action,label])=><button key={action} className="mr-5 mt-2 font-bold hover:text-accent" disabled={working} onClick={()=>moderate([r.id],action)}>{label}</button>)}</div>)}</section>}
      {mode==="review"?null:loading ? (
        <div className="space-y-3">
          {[0, 1, 2].map((i) => (
            <div
              key={i}
              className="h-24 animate-pulse bg-[color:var(--color-line)]/30"
            />
          ))}
        </div>
      ) : visible.length === 0 ? (
        <p className="text-sm text-ink-soft">
          {empty}
        </p>
      ) : (
        <ul className="message-stack">
          {visible.map((comment) => {
            const articleDeleted = comment.articleTitle === "（文章已删除）";
            const pinned = pins.includes(comment.id);
            const parentName = comment.parentId
              ? nicknameById.get(comment.parentId) ?? "已删除的评论"
              : null;

            return (
              <li key={comment.id} id={"message-"+comment.id} className="ui-card p-5 sm:p-6 [overflow-wrap:anywhere]">
                <div className="message-body">
                  <div className="min-w-0 w-full flex-1">
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
                      {comment.isAuthor || comment.nickname === "博主" ? (
                        <span className="px-2 py-0.5 bg-[var(--color-accent)] text-[var(--color-onyx)] text-sm font-black">
                          博主
                        </span>
                      ) : (
                        <span className="font-display text-2xl font-black">
                          {comment.nickname}{unreadSet.has(comment.id)&&<span className="ml-2 inline-block h-2 w-2 rounded-full bg-[var(--color-primary)]" aria-label="未读"/>}
                        </span>
                      )}
                      {parentName && (
                        <span className="text-ink-soft">
                          回复 @{parentName}
                        </span>
                      )}
                      <span className="text-ink-soft">
                        {formatDateTime(comment.createdAt)}
                      </span>
                      {articleDeleted ? (
                        <span className="text-ink-soft">
                          {comment.articleTitle}
                        </span>
                      ) : (
                        <Link
                          href={detailLink(comment)}
                          className="max-w-full sm:max-w-[240px] truncate text-[var(--color-primary)] ui-text-action"
                        >
                          {comment.articleTitle}
                        </Link>
                      )}
                    </div>

                    {comment.quote && (
                      <div className="mt-2 border-l-2 border-[var(--color-accent-dark)] bg-[color:var(--color-line)]/10 px-3 py-1.5 text-xs italic leading-relaxed text-ink-soft max-h-12 overflow-hidden">
                        “{comment.quote}”
                      </div>
                    )}

                    <p className="mt-3 text-lg whitespace-pre-wrap leading-relaxed">
                      {comment.content}
                    </p>
                  </div>

                  <div className="message-actions">
                    <Link href={"/studio/interactions?"+new URLSearchParams({topic:comment.articleSlug,comment:comment.id})+"#votes"}>
                      <Heart size={18} aria-hidden="true"/>赞 {comment.likes} · 明细
                    </Link>
                    {!comment.parentId && comment.content!=="此评论已撤回" && (
                      <button disabled={working} aria-pressed={pinned} onClick={()=>moderate([comment.id],pinned?"unpin":"pin")}>
                        {pinned ? <PinOff size={18}/> : <Pin size={18}/>}{pinned?"取消置顶":"置顶"}
                      </button>
                    )}
                    {!comment.isAuthor && comment.visitorId && (
                      <Link href={"/studio/readers?days=0&focus="+encodeURIComponent(comment.visitorId)+"#reader-"+comment.visitorId}>
                        <UserRound size={18} aria-hidden="true"/>访客管理
                      </Link>
                    )}
                    {!comment.isAuthor&&!answered.has(comment.id)&&comment.content!=="此评论已撤回" && <button className="font-bold text-sm" disabled={working} onClick={()=>moderate([comment.id],ignored.has(comment.id)?"reopen":"dismiss")}>{ignored.has(comment.id)?"恢复待回复":"无需回复"}</button>}
                    {!articleDeleted && (
                      <button
                        type="button"
                        disabled={sending || working}
                        onClick={() =>
                          replyTo?.id === comment.id
                            ? cancelReply()
                            : startReply(comment)
                        }
                        className="message-reply"
                        aria-expanded={replyTo?.id === comment.id}
                      >
                        <Reply size={18} />{replyTo?.id === comment.id ? "取消回复" : "回复"}
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={sending || working}
                      onClick={() => setPendingDelete(comment)}
                      className="message-delete"
                      aria-label="删除评论"
                    >
                      <Trash2 size={18} />删除
                    </button>
                  </div>
                </div>

                {/* 内联回复框 */}
                {replyTo?.id === comment.id && (
                  <div className="reply-sheet">
                    <textarea
                      value={replyContent}
                      onChange={(event) => setReplyContent(event.target.value)}
                      rows={3}
                      maxLength={maxLength}
                      autoFocus
                      placeholder={`回复 ${comment.nickname}…`}
                      className="ui-field"
                      aria-label={"回复 "+comment.nickname}
                    />
                    <div className="flex flex-wrap items-center gap-3 mt-2">
                      <button
                        type="button"
                        onClick={handleReply}
                        disabled={sending || !replyContent.trim()}
                        className="studio-action studio-action-primary"
                      >
                        {sending ? "发送中…" : "发送回复"}
                      </button>
                      <button
                        type="button"
                        disabled={sending}
                        onClick={cancelReply}
                        className="text-xs text-ink-soft hover:text-[var(--color-primary)] transition-colors"
                      >
                        取消
                      </button>
                      <span className="ml-auto text-xs tabular-nums">{replyContent.length}/{maxLength}</span>
                      {replyError && (
                        <span className="text-xs text-[var(--color-danger)]" role="alert">
                          {replyError}
                        </span>
                      )}
                    </div>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}

      {/* 删除确认弹窗 */}
      <ConfirmDialog
        open={!!pendingDelete}
        title="删除评论"
        description={
          pendingDelete
            ? `要删除 ${pendingDelete.nickname} 的这条评论？该评论和回复将一起移入回收站。`
            : ""
        }
        onCancel={() => setPendingDelete(null)}
        onConfirm={handleDelete}
      />
    </div>
  );
}
