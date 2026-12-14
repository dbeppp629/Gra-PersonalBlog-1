/**
 * 消息列表（Client Component）
 * - 按时间倒序展示全站评论
 * - 支持博主回复（统一挂在顶层评论下）与删除
 */
"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, Reply, Trash2 } from "lucide-react";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import type { Comment } from "@/lib/types";

/** 评论 + 所属文章标题 */
interface ManagedComment extends Comment {
  articleTitle: string;
}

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

export function MessagesContent() {
  const router = useRouter();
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
    setLoading(true);
    fetch("/api/comments/manage", { cache: "no-store" })
      .then((res) => res.json())
      .then((data) => {
        setComments(Array.isArray(data?.comments) ? data.comments : []);
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  /** 标记消息已读并刷新顶部未读角标 */
  const markRead = useCallback(() => {
    fetch("/api/studio/messages/read", { method: "POST" })
      .then(() => router.refresh())
      .catch(() => {});
  }, [router]);

  useEffect(() => {
    markRead();
  }, [markRead]);

  useEffect(() => {
    loadComments();
    // 页面重新获得焦点时刷新（例如从文章页返回），同时清除未读角标
    const onFocus = () => {
      loadComments();
      markRead();
    };
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, [loadComments, markRead]);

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
    if (!replyTo) return;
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
    if (!target) return;
    try {
      const res = await fetch(
        `/api/comments/manage?id=${encodeURIComponent(target.id)}`,
        { method: "DELETE" }
      );
      if (!res.ok) {
        alert("删除失败，请重试");
        return;
      }
      loadComments();
      // 刷新服务端布局中的消息角标
      router.refresh();
    } catch {
      alert("网络错误，删除失败");
    }
  };

  return (
    <div>
      {/* 顶部栏 */}
      <div className="flex flex-wrap items-center justify-between gap-4 mb-8">
        <div>
          <Link
            href="/studio"
            className="inline-flex items-center gap-1 text-base font-bold text-[color:var(--color-ink-soft)]/70 hover:text-[var(--color-primary)] transition-colors mb-6"
          >
            <ArrowLeft className="w-4 h-4" />
            返回工作台
          </Link>
          <h1 className="font-display text-6xl lg:text-8xl font-black leading-none tracking-tight">
            <span className="marker-title">消息</span>
          </h1>
          <p className="text-base text-[color:var(--color-ink-soft)]/70 mt-4">
            {loading ? "加载中…" : `共 ${comments.length} 条评论`}
          </p>
        </div>
      </div>

      {/* 评论列表 */}
      {loading ? (
        <div className="space-y-3">
          {[0, 1, 2].map((i) => (
            <div
              key={i}
              className="h-24 animate-pulse bg-[color:var(--color-line)]/30"
            />
          ))}
        </div>
      ) : comments.length === 0 ? (
        <p className="text-sm text-[color:var(--color-ink-soft)]/60">
          暂无评论消息。
        </p>
      ) : (
        <ul className="space-y-4 border-t-[6px] border-[var(--color-ink)] pt-6">
          {comments.map((comment) => {
            const articleDeleted = comment.articleTitle === "（文章已删除）";
            const parentName = comment.parentId
              ? nicknameById.get(comment.parentId) ?? "已删除的评论"
              : null;

            return (
              <li key={comment.id} className="bg-[color:var(--color-line)]/15 p-5 sm:p-6">
                <div className="flex items-start justify-between gap-4">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
                      {comment.isAuthor || comment.nickname === "博主" ? (
                        <span className="px-2 py-0.5 bg-[var(--color-accent)] text-[var(--color-onyx)] text-sm font-black">
                          博主
                        </span>
                      ) : (
                        <span className="font-display text-2xl font-black">
                          {comment.nickname}
                        </span>
                      )}
                      {parentName && (
                        <span className="text-[color:var(--color-ink-soft)]/60">
                          回复 @{parentName}
                        </span>
                      )}
                      <span className="text-[color:var(--color-ink-soft)]/60">
                        {formatDateTime(comment.createdAt)}
                      </span>
                      {articleDeleted ? (
                        <span className="text-[color:var(--color-ink-soft)]/50">
                          {comment.articleTitle}
                        </span>
                      ) : (
                        <Link
                          href={`/studio/preview/${encodeURIComponent(comment.articleSlug)}`}
                          className="max-w-[240px] truncate text-[var(--color-primary)] hover:underline"
                        >
                          {comment.articleTitle}
                        </Link>
                      )}
                      <span className="text-[color:var(--color-ink-soft)]/50">
                        赞 {comment.likes}
                      </span>
                    </div>

                    {comment.quote && (
                      <div className="mt-2 border-l-2 border-[var(--color-accent-dark)] bg-[color:var(--color-line)]/10 px-3 py-1.5 text-xs italic leading-relaxed text-[color:var(--color-ink-soft)]/70 max-h-12 overflow-hidden">
                        “{comment.quote}”
                      </div>
                    )}

                    <p className="mt-3 text-lg whitespace-pre-wrap leading-relaxed">
                      {comment.content}
                    </p>
                  </div>

                  <div className="shrink-0 flex items-center gap-1.5">
                    {!articleDeleted && (
                      <button
                        type="button"
                        onClick={() =>
                          replyTo?.id === comment.id
                            ? cancelReply()
                            : startReply(comment)
                        }
                        className="inline-flex items-center gap-1 px-4 py-2 rounded-full bg-[var(--color-accent)] text-sm font-black text-[var(--color-onyx)]"
                        title="回复评论"
                      >
                        <Reply className="w-4 h-4" />
                        回复
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setPendingDelete(comment)}
                      className="p-2 rounded-full bg-[var(--color-onyx)] text-[#f3efe5] hover:bg-[var(--color-primary)] transition-colors"
                      title="删除评论"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                {/* 内联回复框 */}
                {replyTo?.id === comment.id && (
                  <div className="mt-3 border-l-2 border-[color:var(--color-accent)] pl-3">
                    <textarea
                      value={replyContent}
                      onChange={(event) => setReplyContent(event.target.value)}
                      rows={3}
                      maxLength={500}
                      autoFocus
                      placeholder={`回复 ${comment.nickname}…`}
                      className="w-full border border-[color:var(--color-line)] bg-transparent px-3 py-2 text-sm outline-none focus:border-[var(--color-primary)] resize-y"
                    />
                    <div className="flex flex-wrap items-center gap-3 mt-2">
                      <button
                        type="button"
                        onClick={handleReply}
                        disabled={sending || !replyContent.trim()}
                        className="px-5 py-2 rounded-full bg-[var(--color-onyx)] text-[var(--color-accent)] text-sm font-black transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                      >
                        {sending ? "发送中…" : "发送回复"}
                      </button>
                      <button
                        type="button"
                        onClick={cancelReply}
                        className="text-xs text-[color:var(--color-ink-soft)]/60 hover:text-[var(--color-primary)] transition-colors"
                      >
                        取消
                      </button>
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
            ? `确定删除 ${pendingDelete.nickname} 的这条评论？其下的回复也会一并删除，且无法恢复。`
            : ""
        }
        onCancel={() => setPendingDelete(null)}
        onConfirm={handleDelete}
      />
    </div>
  );
}
