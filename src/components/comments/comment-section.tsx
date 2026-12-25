/**
 * 评论区组件
 * - 展示评论与回复（多轮对话）
 * - 任何访客都可以评论或回复
 * - Client Component：包含表单交互逻辑
 */
"use client";
import {MessageReturn} from "@/components/layout/message-return";
import {useRouter} from "next/navigation";
import {CommentAuthor} from "./comment-author";
import { ChangingCount, MotionRows } from "@/components/motion/feedback";
import { contentAction } from "../layout/content-tracking";

import { useEffect, useEffectEvent, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { MessageSquare, Pin, PinOff, Trash2, Heart, ArrowRight, Moon, ChevronDown, Quote, Reply } from "lucide-react";
import type { Comment } from "@/lib/types";
import { formatRelativeTime, isValidEmail } from "@/lib/utils";
import { CommentText } from "./comment-text";
import { commentTree, discussionRows } from "@/lib/comment-tree";
import { CommentForm } from "./comment-form";
import { useCommentIdentity } from "./comment-identity";

/**
 * 评论区组件 Props
 */
interface CommentSectionProps {
  inbox?:string;
  initialPin?:string;
  shareId?: string;
  onCountChange?: (count: number) => void;
  /** 文章 slug */
  articleSlug: string;
  /** 初始评论列表（从 SSR 传入） */
  initialComments: Comment[];
}

/**
 * 评论区组件
 * 支持游客评论与回复，无需登录
 */
export function CommentSection({
  inbox, initialPin="",
  shareId,
  onCountChange,
  articleSlug,
  initialComments,
}: CommentSectionProps) {
  // 本地状态管理评论列表（包含用户刚提交的评论与回复）
  const [comments, setComments] = useState<Comment[]>(initialComments);
  useEffect(() => {
    onCountChange?.(comments.length);
  }, [comments.length, onCountChange]);
  const { likedIds,setLikedIds,preferences,nickname,email,isBlogger,notify, onPublished } = useCommentIdentity();
  const verify=preferences.verifiedOnly&&!preferences.confirmed&&!isBlogger;
  const [content, setContent] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const [pendingLikeIds, setPendingLikeIds] = useState<Set<string>>(new Set());
  const [failedLike,setFailedLike] = useState("");
  const [sort, setSort] = useState<typeof preferences.sort>();
  const [pin,setPin] = useState(initialPin);
  const [expanded, setExpanded] = useState<Map<string, boolean>>(new Map());
  const { rows, byId, rootById } = useMemo(
    () => discussionRows(comments, pin, { ...preferences, sort:sort ?? preferences.sort }, expanded),
    [comments, pin, preferences, sort, expanded]
  );
  const [replyTo, setReplyTo] = useState<string | null>(null);
  const [replyContent, setReplyContent] = useState("");
  const [replySubmitting, setReplySubmitting] = useState(false);
  const [replyError, setReplyError] = useState<string | null>(null);
  /** 组件加载时间，用于服务端识别瞬间提交的机器人 */
  const renderedAtRef = useRef(0);
  useEffect(() => { renderedAtRef.current = Date.now(); }, []);

  useEffect(()=>{
    function undo(event:Event) {
      const c = (event as CustomEvent<Comment>).detail;
      if (c.articleSlug!==articleSlug) return;
      setComments(prev=>prev.some(row=>row.parentId===c.id)
        ? prev.map(row=>row.id===c.id ? {...row,content:"此评论已撤回",nickname:"访客",quote:undefined} : row)
        : prev.filter(row=>row.id!==c.id));
      if (c.parentId) {
        setReplyTo(c.parentId);
        setReplyContent(prev=>prev ? prev+"\n"+c.content : c.content);
      } else setContent(prev=>prev ? prev+"\n"+c.content : c.content);
    }
    window.addEventListener("moon:withdraw",undo);
    return ()=>window.removeEventListener("moon:withdraw",undo);
  },[articleSlug]);
  const [anchor, setAnchor] = useState("");
  const locate = useEffectEvent(() => {
      if (!location.hash.startsWith("#comment-")) return;
      const id = location.hash.slice("#comment-".length);
      const root = rootById.get(id);
      if (!root) return;
      if (root !== id) setExpanded(prev => new Map(prev).set(root, true));
      setAnchor(id);
  });
  useEffect(() => {
    const onHashChange = () => locate();
    const frame = requestAnimationFrame(onHashChange);
    window.addEventListener("hashchange", onHashChange);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("hashchange", onHashChange);
    };
  }, []);
  useEffect(() => {
    if (!anchor) return;
    const target = document.getElementById("comment-" + anchor);
    if (!target) return;
    target.scrollIntoView({block:"center"});
    target.classList.add("moon-anchor-highlight");
    const timer = setTimeout(() => target.classList.remove("moon-anchor-highlight"), 2200);
    return () => { clearTimeout(timer); target.classList.remove("moon-anchor-highlight"); };
  }, [anchor]);
  const [clock, setClock] = useState<number | null>(null);
  useEffect(() => {
    const init = requestAnimationFrame(() => {

      setClock(Date.now());
    });
    const interval = window.setInterval(() => setClock(Date.now()), 60000);
    return () => { cancelAnimationFrame(init); window.clearInterval(interval); };
  }, []);

  /** 接收正文中刚发布的段落评价，实时插入评论列表 */
  useEffect(() => {
    const onCreated = (event: Event) => {
      const detail = (event as CustomEvent<Comment>).detail;
      if (!detail || detail.articleSlug !== articleSlug) return;
      setComments((prev) =>
        prev.some((comment) => comment.id === detail.id)
          ? prev
          : [detail, ...prev]
      );
    };
    window.addEventListener("moon:comment-created", onCreated);
    return () => window.removeEventListener("moon:comment-created", onCreated);
  }, [articleSlug]);

  /** 点击段落引用时定位到原文并短暂高亮 */
  const focusAnchor = (anchorId?: string) => {
    if (!anchorId) return;
    const block = document.querySelector<HTMLElement>(
      `[data-block-id="${CSS.escape(anchorId)}"]`
    );
    if (!block) return;
    block.scrollIntoView({ behavior: "auto", block: "center" });
    block.classList.add("moon-anchor-highlight");
    window.setTimeout(
      () => block.classList.remove("moon-anchor-highlight"),
      1800
    );
  };

  /**
   * 提交评论或回复：写入服务端，成功后插入本地列表
   * 返回错误提示，成功时返回 null
   */
  const submitComment = async (
    text: string,
    parentId?: string
  ): Promise<string | null> => {
    if (!nickname.trim() || !text.trim()) return "请填写昵称和评论内容";
    if (!isBlogger && !isValidEmail(email)) return "请填写有效的邮箱";

    try {
      const res = await fetch("/api/comments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...(shareId ? { shareId } : { articleSlug }),
          nickname: nickname.trim(),
          content: text.trim(),
          notify, renderedAt: renderedAtRef.current,
          ...(!isBlogger ? { email: email.trim() } : {}),
          ...(parentId ? { parentId } : {}),
        }),
      });

      const data = await res.json().catch(() => null);
      if (!res.ok) {
        return typeof data?.error === "string" ? data.error : "发送失败，请重试";
      }
      if (data?.comment) {
        if (parentId && !data.pending) {
          const root = rootById.get(parentId) ?? parentId;
          setExpanded(prev => new Map(prev).set(root, true));
        }
        contentAction(shareId?"share:"+shareId:articleSlug,"comment");
        onPublished(data.comment, !!data.pending);
        if (!data.pending) setComments((prev) => [data.comment as Comment, ...prev]);
      }
      return null;
    } catch {
      return "网络错误，请稍后重试";
    }
  };

  /** 发表顶层评论 */
  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setFormError(null);
    const error = await submitComment(content);
    if (error) setFormError(error);
    else setContent("");
    setSubmitting(false);
  };

  /** 发表回复 */
  const handleReplySubmit = async (e: React.FormEvent, parentId: string) => {
    e.preventDefault();
    setReplySubmitting(true);
    setReplyError(null);
    const error = await submitComment(replyContent, parentId);
    if (error) {
      // 失败时保留输入内容，用户可直接重试
      setReplyError(error);
    } else {
      setReplyContent("");
      setReplyTo(null);
    }
    setReplySubmitting(false);
  };

  /**
   * 点赞 / 取消点赞评论（toggle）。
   * 已点赞 → 发 -1；未点赞 → 发 +1。乐观更新 + 失败回滚。
   */
  const handleLike = async (commentId: string) => {
    if (pendingLikeIds.has(commentId)) return;

    setFailedLike("");
    const already = likedIds.has(commentId);
    const delta = already ? -1 : +1;

    setPendingLikeIds((prev) => new Set(prev).add(commentId));
    // 乐观更新：翻转赞数（-1 时不低于 0）
    setComments((prev) =>
      prev.map((c) =>
        c.id === commentId ? { ...c, likes: Math.max(0, c.likes + delta) } : c
      )
    );
    // 本地状态立即翻转（让心形先变空心/实心）
    if (already) {
      setLikedIds((prev) => {
        const next = new Set(prev);
        next.delete(commentId);
        return next;
      });
    } else {
      setLikedIds((prev) => new Set(prev).add(commentId));
    }

    try {
      const res = await fetch("/api/comments/like", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: commentId, delta, shareId }),
      });
      if (!res.ok) throw new Error("like failed");

      const data = await res.json();
      const likes = typeof data?.likes === "number" ? data.likes : null;
      if (likes !== null) {
        if(delta>0)contentAction(shareId?"share:"+shareId:articleSlug,"like");
        setComments((prev) =>
          prev.map((c) =>
            c.id === commentId
              ? {
                  ...c,
                  likes,
                }
              : c
          )
        );
      }
    } catch {
      setFailedLike(commentId);
      // 回滚：赞数还原
      setComments((prev) =>
        prev.map((c) =>
          c.id === commentId ? { ...c, likes: Math.max(0, c.likes - delta) } : c
        )
      );
      // 回滚本地状态
      if (already) {
        setLikedIds((prev) => new Set(prev).add(commentId));
      } else {
        setLikedIds((prev) => {
          const next = new Set(prev);
          next.delete(commentId);
          return next;
        });
      }
    } finally {
      setPendingLikeIds((prev) => {
        const next = new Set(prev);
        next.delete(commentId);
        return next;
      });
    }
  };

  const router=useRouter();
  const [deleting,setDeleting]=useState("");
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  async function moderate(id:string,action:"pin"|"unpin"|"delete"){
    if(busy||!isBlogger)return;
    setBusy(true);
    setError("");
    try{
      const path="/api/comments/manage";
      const res=action==="delete"
        ?await fetch(path+"?id="+encodeURIComponent(id),{method:"DELETE"})
        :await fetch(path,{method:"PATCH",body:JSON.stringify({id,action})});
      if(!res.ok)throw Error();
      if(action==="delete"){
        const removed=new Set([id]);
        for(const {comment} of commentTree(comments,new Set()).rows){
          if(comment.parentId&&removed.has(comment.parentId))removed.add(comment.id);
        }
        setComments(prev=>prev.filter(c=>!removed.has(c.id)));
        if(replyTo&&removed.has(replyTo))setReplyTo(null);
        if(removed.has(pin))setPin("");
        setDeleting("");
      }else setPin(action==="pin"?id:"");
      router.refresh();
    }catch{setError(id);}
    finally{setBusy(false);}
  }
  const renderComment = ({ comment, depth, direct, total, hidden }: typeof rows[number]) => {
    const isReply = depth > 0;
    const parent = comment.parentId ? byId.get(comment.parentId) : undefined;
    const author=comment.isAuthor || comment.nickname==="博主";
    const pinned=pin===comment.id;
    const identity=<>
      <span className="comment-avatar" aria-hidden="true">
        {author?<Moon size={isReply?15:19} fill="currentColor"/>:Array.from(comment.nickname)[0]?.toUpperCase()}
      </span>
      <strong>{author?"博主":comment.nickname}</strong>
    </>;
    return (
    <div key={comment.id} id={`comment-${comment.id}`} tabIndex={-1}
      className={isReply?"comment-entry is-response":"comment-entry"}
      data-author={author||undefined} data-pinned={pinned||undefined}>
      <div className="comment-line">
        {isBlogger&&!author&&comment.content!=="此评论已撤回"
          ? <CommentAuthor id={comment.id}>{identity}</CommentAuthor>
          : <div className="comment-person">{identity}</div>}
        {parent&&<button type="button" className="comment-target" title={"查看 "+parent.nickname+" 的留言"}
          onClick={()=>{
            const target=document.getElementById("comment-"+parent.id);
            target?.focus({preventScroll:true});
            target?.scrollIntoView({block:"center"});
          }}>
          <ArrowRight size={13} aria-hidden="true"/><span>{parent.nickname}</span>
        </button>}
        <time dateTime={comment.createdAt}>
          {clock===null?comment.createdAt.slice(0,10):formatRelativeTime(comment.createdAt,clock)}
        </time>
        {pinned&&<span className="comment-pin"><Pin size={14} fill="currentColor"/>置顶</span>}
        {isBlogger&&<div className="comment-admin">
          {!comment.parentId&&comment.content!=="此评论已撤回"&&
            <button type="button" aria-label={pinned?"取消置顶":"置顶"} title={pinned?"取消置顶":"置顶"}
              disabled={busy} onClick={()=>moderate(comment.id,pinned?"unpin":"pin")}>
              {pinned?<PinOff size={18}/>:<Pin size={18}/>}<span>{pinned?"取消置顶":"置顶"}</span>
            </button>}
          <button type="button" className="comment-delete" aria-label="删除评论" title="删除评论"
            disabled={busy} aria-expanded={deleting===comment.id}
            onClick={()=>setDeleting(deleting===comment.id?"":comment.id)}><Trash2 size={18}/><span>删除</span></button>
        </div>}
      </div>
      {isBlogger&&deleting===comment.id&&<div className="comment-confirm">
        <span>将此评论{direct?"及下级回复":""}移入回收站？</span>
        <button type="button" disabled={busy} onClick={()=>setDeleting("")}>取消</button>
        <button type="button" className="text-danger" disabled={busy} onClick={()=>moderate(comment.id,"delete")}>确认删除</button>
      </div>}
      {error===comment.id&&<span role="alert">操作失败，请刷新后检查登录状态</span>}

      {comment.quote&&<button type="button" className="comment-quote" onClick={()=>focusAnchor(comment.anchorId)}
        disabled={!comment.anchorId} title={comment.anchorId?"定位到原文段落":comment.quote}>
        <Quote size={14} aria-hidden="true"/><span className="line-clamp-2">{comment.quote}</span>
      </button>}
      <CommentText content={comment.content} lines={preferences.foldLines}/>
      <div className="comment-tools">
        <button type="button" onClick={()=>handleLike(comment.id)} disabled={pendingLikeIds.has(comment.id)}
          aria-label={`${likedIds.has(comment.id)?"取消点赞":"点赞"}，已有 ${comment.likes} 个赞`}
          aria-pressed={likedIds.has(comment.id)}>
          <Heart size={19} aria-hidden="true" fill={likedIds.has(comment.id)?"currentColor":"none"}/>
          点赞{comment.likes>0 && <ChangingCount value={comment.likes}/>}
        </button>
        {!verify&&<button type="button" aria-expanded={replyTo===comment.id}
          onClick={()=>{
            setReplyTo(cur=>cur===comment.id?null:comment.id);
            setReplyContent("");
            setReplyError(null);
          }}>
          <Reply size={19} aria-hidden="true"/>{replyTo===comment.id?"取消回复":"回复"}
        </button>}
        {total > 0 && <button type="button" className="branch-toggle" aria-expanded={!hidden}
          onClick={() => setExpanded(prev => new Map(prev).set(comment.id, hidden > 0))}>
          {hidden ? (hidden === total ? "展开 " : "展开剩余 ") + hidden + " 条回复" : "收起回复"}
          <ChevronDown size={17} aria-hidden="true"/>
        </button>}
      </div>

      {failedLike===comment.id && <p role="alert">点赞未能保存，请重试。</p>}
      {!verify && replyTo === comment.id && (
        <CommentForm replyTo={comment.nickname} value={replyContent} onChange={setReplyContent}
          onSubmit={e=>handleReplySubmit(e,comment.id)} error={replyError} submitting={replySubmitting}
          onCancel={()=>{ setReplyTo(null); setReplyContent(""); setReplyError(null); }} />
      )}
    </div>
    );
  };

  return (
    <section
      id="comments"
      className={shareId ? "discussion-compact" : "discussion-full"}
    >
      {inbox&&<div className="sticky top-16 z-10 mb-4 w-fit"><MessageReturn inbox={inbox}/></div>}
      {!shareId && <ParagraphMarkers key={articleSlug} comments={comments} />}
      <div className="interaction-heading">
        <h2>评论<span className="studio-count">{comments.length}</span></h2>
        {rows.some((row,index)=>index>0&&row.depth===0) && <div className="comment-order" role="group" aria-label="评论排序">
          {([["newest","最新"],["oldest","最早"],["likes","最多赞"]] as const).map(([key,label])=>
            <button type="button" key={key} aria-pressed={(sort ?? preferences.sort)===key} onClick={()=>setSort(key)}>{label}</button>
          )}
        </div>}
      </div>
      <CommentForm value={content} onChange={setContent} onSubmit={handleSubmit} submitting={submitting} error={formError}/>

      <MotionRows className="discussion-rows" revision={JSON.stringify([replyTo, rows.map(({comment}) => comment.id)])}>
        {rows.length === 0 ? (
          <p className="py-4 text-base font-medium text-ink-soft">
            还没有评论，快来抢沙发吧！
          </p>
        ) : (
          rows.map(renderComment)
        )}
      </MotionRows>
    </section>
  );
}


function ParagraphMarkers({ comments }: { comments: Comment[] }) {
  const [blocks, setBlocks] = useState<Map<string, Element>>();
  useEffect(() => {
    // 正文在挂载后分配段落锚点，下一帧再读取。
    const frame = requestAnimationFrame(() => {
      const anchors = new Map<string, Element>();
      document.querySelectorAll<HTMLElement>(".article-content [data-block-id]").forEach(block => {
        const target = block.matches("table") ? block.querySelector("td,th") : block;
        if (target) anchors.set(block.dataset.blockId!, target);
      });
      setBlocks(anchors);
    });
    return () => cancelAnimationFrame(frame);
  }, []);

  if (!blocks) return null;
  const groups = new Map<string, Comment[]>();
  for (const comment of comments) {
    if (!comment.anchorId || !comment.quote || comment.content === "此评论已撤回") continue;
    const group = groups.get(comment.anchorId);
    if (group) group.push(comment);
    else groups.set(comment.anchorId, [comment]);
  }

  return Array.from(groups, ([anchor, group]) => {
    const block = blocks.get(anchor);
    if (!block) return null;
    const label = "查看本段 " + group.length + " 条评价";
    return createPortal(
      <button type="button" className="paragraph-marker" title={label} aria-label={label}
        data-count={group.length} onClick={() => {
          const target = document.getElementById("comment-" + group[0].id);
          if (!target) return;
          target.focus({ preventScroll: true });
          target.scrollIntoView({ block: "center", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth" });
        }}>
        <MessageSquare aria-hidden="true" size={18} strokeWidth={2.5} />
      </button>,
      block, anchor
    );
  });
}
