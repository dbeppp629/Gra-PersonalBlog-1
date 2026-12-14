/**
 * 评论区组件
 * - 展示评论与回复（楼中楼，一级回复）
 * - 任何访客都可以评论或回复
 * - Client Component：包含表单交互逻辑
 */
"use client";

import { useEffect, useRef, useState } from "react";
import { Send, Heart, CornerDownRight, Quote } from "lucide-react";
import type { Comment } from "@/lib/types";
import { formatRelativeTime, isValidEmail } from "@/lib/utils";

/** 本机已点赞的评论 id，刷新后心形仍保持点亮，且同一条只计一次 */
const LIKED_STORAGE_KEY = "moon-comment-likes";

function readLikedIds(): string[] {
  try {
    const raw = localStorage.getItem(LIKED_STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed)
      ? parsed.filter((id): id is string => typeof id === "string")
      : [];
  } catch {
    return [];
  }
}

function rememberLikedId(id: string) {
  const ids = new Set(readLikedIds());
  ids.add(id);
  localStorage.setItem(LIKED_STORAGE_KEY, JSON.stringify([...ids]));
}

function forgetLikedId(id: string) {
  const ids = new Set(readLikedIds());
  ids.delete(id);
  localStorage.setItem(LIKED_STORAGE_KEY, JSON.stringify([...ids]));
}

/**
 * 评论区组件 Props
 */
interface CommentSectionProps {
  /** 文章 slug */
  articleSlug: string;
  /** 初始评论列表（从 SSR 传入） */
  initialComments: Comment[];
  /** 该访客上次使用的昵称（从 Cookie 记忆，自动回填） */
  initialNickname?: string;
  /** 该访客上次填写的邮箱（从 Cookie 记忆，自动回填） */
  initialEmail?: string;
  /** 当前访问者是否为博主本人（登录工作台后打开文章） */
  isBlogger?: boolean;
}

/**
 * 评论区组件
 * 支持游客评论与回复，无需登录
 */
export function CommentSection({
  articleSlug,
  initialComments,
  initialNickname = "",
  initialEmail = "",
  isBlogger = false,
}: CommentSectionProps) {
  // 本地状态管理评论列表（包含用户刚提交的评论与回复）
  const [comments, setComments] = useState<Comment[]>(initialComments);
  const [nickname, setNickname] = useState(initialNickname);
  const [email, setEmail] = useState(initialEmail);
  const [content, setContent] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [likedIds, setLikedIds] = useState<Set<string>>(new Set());
  const [pendingLikeIds, setPendingLikeIds] = useState<Set<string>>(new Set());
  /** 当前展开回复框的评论 id */
  const [replyTo, setReplyTo] = useState<string | null>(null);
  const [replyContent, setReplyContent] = useState("");
  const [replySubmitting, setReplySubmitting] = useState(false);
  const [replyError, setReplyError] = useState<string | null>(null);
  /** 组件加载时间，用于服务端识别瞬间提交的机器人 */
  const renderedAtRef = useRef(Date.now());

  useEffect(() => {
    setLikedIds(new Set(readLikedIds()));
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
    block.scrollIntoView({ behavior: "smooth", block: "center" });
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
          articleSlug,
          nickname: nickname.trim(),
          content: text.trim(),
          renderedAt: renderedAtRef.current,
          ...(!isBlogger ? { email: email.trim() } : {}),
          ...(parentId ? { parentId } : {}),
        }),
      });

      const data = await res.json().catch(() => null);
      if (!res.ok) {
        return typeof data?.error === "string" ? data.error : "发送失败，请重试";
      }
      if (data?.comment) {
        setComments((prev) => [data.comment as Comment, ...prev]);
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
      forgetLikedId(commentId);
      setLikedIds((prev) => {
        const next = new Set(prev);
        next.delete(commentId);
        return next;
      });
    } else {
      rememberLikedId(commentId);
      setLikedIds((prev) => new Set(prev).add(commentId));
    }

    try {
      const res = await fetch("/api/comments/like", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: commentId, delta }),
      });
      if (!res.ok) throw new Error("like failed");

      const data = await res.json();
      const likes = typeof data?.likes === "number" ? data.likes : null;
      if (likes !== null) {
        setComments((prev) =>
          prev.map((c) =>
            c.id === commentId
              ? {
                  ...c,
                  // +1 场景取 max（乐观 -0 vs 服务端 +1）；-1 场景取 min（乐观 +0 vs 服务端 -1）
                  likes: delta > 0 ? Math.max(c.likes, likes) : Math.min(c.likes, likes),
                }
              : c
          )
        );
      }
    } catch {
      // 回滚：赞数还原
      setComments((prev) =>
        prev.map((c) =>
          c.id === commentId ? { ...c, likes: Math.max(0, c.likes - delta) } : c
        )
      );
      // 回滚本地状态
      if (already) {
        rememberLikedId(commentId);
        setLikedIds((prev) => new Set(prev).add(commentId));
      } else {
        forgetLikedId(commentId);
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

  /** 顶层评论：没有父评论，或父评论已不存在 */
  const topLevel = comments.filter(
    (c) => !c.parentId || !comments.some((p) => p.id === c.parentId)
  );

  /** 某条评论下的回复，按时间正序（对话顺序） */
  const repliesOf = (id: string) =>
    comments
      .filter((c) => c.parentId === id)
      .sort(
        (a, b) =>
          new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()
      );

  /** 单条评论渲染（顶层与回复共用） */
  const renderComment = (comment: Comment, isReply = false) => (
    <div key={comment.id} id={`comment-${comment.id}`} className={isReply ? "py-4" : "py-7"}>
      <div className="flex items-center gap-3 mb-2">
        {/* 头像：墨黑圆盘 + 酸黄首字母 */}
        <div
          className={`${
            isReply ? "w-8 h-8 text-sm" : "w-11 h-11 text-xl"
          } rounded-full bg-[var(--color-onyx)] flex items-center justify-center text-[var(--color-accent)] font-display font-black flex-shrink-0`}
        >
          {comment.nickname.charAt(0).toUpperCase()}
        </div>
        <div className="flex-1 min-w-0">
          {comment.isAuthor || comment.nickname === "博主" ? (
            <span className="inline-block text-[11px] px-1.5 py-px rounded-sm bg-[var(--color-accent)] text-[var(--color-onyx)] font-bold">
              博主
            </span>
          ) : (
            <span className="font-semibold text-sm">{comment.nickname}</span>
          )}
          <div className="text-xs text-[color:var(--color-ink-soft)]/70">
            {formatRelativeTime(comment.createdAt)}
          </div>
        </div>

        {/* 点赞 */}
        <button
          type="button"
          onClick={() => handleLike(comment.id)}
          disabled={likedIds.has(comment.id) || pendingLikeIds.has(comment.id)}
          aria-pressed={likedIds.has(comment.id)}
          className={`flex items-center gap-1 px-2 py-1 rounded text-xs transition-colors disabled:cursor-default ${
            likedIds.has(comment.id)
              ? "text-[var(--color-primary)]"
              : "text-[color:var(--color-ink-soft)]/70 hover:text-[var(--color-primary)] disabled:opacity-60"
          }`}
        >
          <Heart
            className="w-3.5 h-3.5"
            fill={likedIds.has(comment.id) ? "currentColor" : "none"}
          />
          {comment.likes}
        </button>

        {/* 回复按钮：仅顶层评论可回复（一级回复） */}
        {!isReply && (
          <button
            type="button"
            onClick={() => {
              setReplyTo((cur) => (cur === comment.id ? null : comment.id));
              setReplyContent("");
              setReplyError(null);
            }}
            className="flex items-center gap-1 px-2 py-1 rounded text-xs text-[color:var(--color-ink-soft)]/70 hover:text-[var(--color-primary)] transition-colors"
          >
            <CornerDownRight className="w-3.5 h-3.5" />
            回复
          </button>
        )}
      </div>

      {/* 段落引用：点击定位到原文 */}
      {comment.quote && (
        <div className={isReply ? "pl-10" : "pl-12"}>
          <button
            type="button"
            onClick={() => focusAnchor(comment.anchorId)}
            disabled={!comment.anchorId}
            title={comment.anchorId ? "定位到原文段落" : comment.quote}
            className={`flex w-full items-start gap-2 mb-2 border-l-2 border-[var(--color-accent-dark)] bg-[color:var(--color-line)]/10 px-3 py-2 text-left text-xs italic leading-relaxed text-[color:var(--color-ink-soft)]/75 transition-colors ${
              comment.anchorId
                ? "hover:border-[var(--color-primary)] hover:text-[var(--color-ink)] cursor-pointer"
                : "cursor-default"
            }`}
          >
            <Quote className="mt-0.5 w-3 h-3 shrink-0" />
            <span className="max-h-12 overflow-hidden">“{comment.quote}”</span>
          </button>
        </div>
      )}

      <p
        className={`text-base leading-relaxed whitespace-pre-wrap ${
          isReply ? "pl-11" : "pl-14"
        }`}
      >
        {comment.content}
      </p>

      {/* 回复表单 */}
      {!isReply && replyTo === comment.id && (
        <form
          onSubmit={(e) => handleReplySubmit(e, comment.id)}
          className="mt-3 ml-12"
        >
          {isBlogger ? (
            <div className="mb-3 flex items-center gap-2 font-display text-lg font-black leading-none">
              以
              <span className="rounded-full bg-[var(--color-accent)] px-3 py-1 text-[var(--color-onyx)]">
                博主
              </span>
              身份回复
            </div>
          ) : (
            <div className="mb-2 flex flex-wrap items-center gap-2">
              <input
                type="text"
                placeholder="你的昵称"
                value={nickname}
                onChange={(e) => setNickname(e.target.value)}
                maxLength={20}
                required
                className="w-40 px-4 py-1.5 rounded-full bg-transparent border border-[color:var(--color-line)] focus:border-primary outline-none text-sm"
              />
              <input
                type="email"
                placeholder="你的邮箱（接收回复通知）"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                maxLength={254}
                required
                className="w-56 px-4 py-1.5 rounded-full bg-transparent border border-[color:var(--color-line)] focus:border-primary outline-none text-sm"
              />
              <span className="text-xs text-[color:var(--color-ink-soft)]/50">
                邮箱仅用于接收回复通知
              </span>
            </div>
          )}
          <textarea
            placeholder={`回复 ${comment.nickname}...`}
            value={replyContent}
            onChange={(e) => setReplyContent(e.target.value)}
            maxLength={500}
            rows={3}
            required
            className="w-full px-3 py-2 rounded-2xl bg-transparent border border-[color:var(--color-line)] focus:border-primary outline-none text-sm resize-none"
          />
          {replyError && (
            <p className="text-xs text-[var(--color-danger)] mt-1">{replyError}</p>
          )}
          <div className="flex items-center justify-between mt-2">
            <span className="text-xs text-[color:var(--color-ink-soft)]/50">
              {replyContent.length}/500
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setReplyTo(null);
                  setReplyContent("");
                  setReplyError(null);
                }}
                className="px-4 py-1.5 rounded-full border border-[color:var(--color-line)] text-xs hover:border-[var(--color-primary)] hover:text-[var(--color-primary)] transition-colors"
              >
                取消
              </button>
              <button
                type="submit"
                disabled={
                  replySubmitting ||
                  !nickname.trim() ||
                  !replyContent.trim() ||
                  (!isBlogger && !isValidEmail(email))
                }
                className="flex items-center gap-1.5 px-4 py-1.5 rounded-full bg-primary text-[var(--color-primary-contrast)] text-xs hover:bg-primary-dark disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
              >
                <Send className="w-3.5 h-3.5" />
                {replySubmitting ? "发送中..." : "发送回复"}
              </button>
            </div>
          </div>
        </form>
      )}

      {/* 回复列表：缩进 + 竖线，与顶层评论区分 */}
      {!isReply && repliesOf(comment.id).length > 0 && (
        <div className="mt-3 ml-4 pl-5 border-l-4 border-[var(--color-accent)]">
          {repliesOf(comment.id).map((reply) => renderComment(reply, true))}
        </div>
      )}
    </div>
  );

  return (
    <section
      id="comments"
      className="mt-20 pt-10 border-t-[6px] border-[var(--color-ink)]"
    >
      <h2 className="mb-10 flex items-end gap-4 font-display text-6xl font-black leading-none tracking-tight lg:text-8xl">
        <span className="marker-title">评论</span>
        <span className="mb-1 flex h-12 min-w-12 items-center justify-center rounded-full bg-[var(--color-primary)] px-3 text-2xl font-black leading-none text-white lg:h-16 lg:min-w-16 lg:text-3xl">
          {comments.length}
        </span>
      </h2>

      {/* 评论表单：墨黑海报块 */}
      <form onSubmit={handleSubmit} className="comment-form mb-10 rounded-[2rem] bg-[#0d0d12] p-6 text-[#f3efe5] lg:p-9">
        <div className="mb-3">
          {isBlogger ? (
            <div className="flex flex-wrap items-center gap-3 font-display text-2xl font-black leading-none lg:text-4xl">
              以
              <span className="rounded-full bg-[var(--color-accent)] px-4 py-1.5 text-[var(--color-onyx)]">
                博主
              </span>
              身份评论
            </div>
          ) : (
            <>
              <div className="grid gap-2 sm:grid-cols-2">
                <input
                  type="text"
                  placeholder="你的昵称"
                  value={nickname}
                  onChange={(e) => setNickname(e.target.value)}
                  maxLength={20}
                  className="w-full px-4 py-2 rounded-full bg-transparent border-2 border-[#f3efe5]/25 text-[#f3efe5] placeholder:text-[#f3efe5]/40 focus:border-[var(--color-accent)] outline-none text-sm"
                  required
                />
                <input
                  type="email"
                  placeholder="你的邮箱（接收回复通知）"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  maxLength={254}
                  className="w-full px-4 py-2 rounded-full bg-transparent border-2 border-[#f3efe5]/25 text-[#f3efe5] placeholder:text-[#f3efe5]/40 focus:border-[var(--color-accent)] outline-none text-sm"
                  required
                />
              </div>
              <p className="mt-1.5 text-xs text-[#f3efe5]/50">
                邮箱仅用于接收回复通知，不会公开展示
              </p>
            </>
          )}
        </div>
        <div className="mb-3">
          <textarea
            placeholder="写下你的想法...（任何人都可以评论）"
            value={content}
            onChange={(e) => setContent(e.target.value)}
            maxLength={500}
            rows={4}
            className="w-full px-4 py-3 rounded-2xl bg-transparent border-2 border-[#f3efe5]/25 text-[#f3efe5] placeholder:text-[#f3efe5]/40 focus:border-[var(--color-accent)] outline-none text-sm resize-none"
            required
          />
        </div>
        {formError && (
          <p className="mb-2 text-xs text-[var(--color-danger)]" role="alert">
            {formError}
          </p>
        )}
        <div className="flex items-center justify-between">
          <span className="text-xs text-[#f3efe5]/50">{content.length}/500</span>
          <button
            type="submit"
            disabled={
              submitting ||
              !nickname.trim() ||
              !content.trim() ||
              (!isBlogger && !isValidEmail(email))
            }
            className="flex items-center gap-2 rounded-full bg-[var(--color-accent)] px-7 py-3 text-base font-black text-[var(--color-onyx)] hover:bg-[var(--color-primary)] hover:text-white disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
          >
            <Send className="w-4 h-4" />
            {submitting ? "发送中..." : "发表评论"}
          </button>
        </div>
      </form>

      {/* 评论列表（无卡片：细线分隔） */}
      <div>
        {topLevel.length === 0 ? (
          <p className="py-10 font-display text-3xl font-black text-[color:var(--color-ink)]/30 lg:text-5xl">
            还没有评论，快来抢沙发吧！
          </p>
        ) : (
          topLevel.map((comment) => renderComment(comment))
        )}
      </div>
    </section>
  );
}
