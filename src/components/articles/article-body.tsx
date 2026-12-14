/**
 * 文章正文（Client Component）
 * - 渲染富文本正文
 * - 选中正文文字后浮出“评价这段”按钮
 * - 弹窗中填写评价，携带引用文字与段落锚点提交
 */
"use client";

import { useEffect, useRef, useState } from "react";
import { MessageSquarePlus, Send, X } from "lucide-react";
import type { Comment } from "@/lib/types";
import { isValidEmail } from "@/lib/utils";
import { translateText, useI18n } from "@/lib/i18n";

/** 正文中可被引用的块级元素 */
const BLOCK_SELECTOR =
  "p, h2, h3, h4, h5, h6, blockquote, pre, li, figure, table";

/** 选中文字后浮动按钮的位置与引用信息 */
interface SelectionState {
  top: number;
  left: number;
  quote: string;
  anchorId: string;
}

interface ArticleBodyProps {
  /** 正文 HTML */
  html: string;
  /** 文章 slug */
  articleSlug: string;
  /** 访客上次使用的昵称（自动回填） */
  initialNickname?: string;
  /** 访客上次填写的邮箱（自动回填） */
  initialEmail?: string;
  /** 当前访问者是否为博主本人（登录工作台后打开文章） */
  isBlogger?: boolean;
}

export function ArticleBody({
  html,
  articleSlug,
  initialNickname = "",
  initialEmail = "",
  isBlogger = false,
}: ArticleBodyProps) {
  const contentRef = useRef<HTMLDivElement>(null);
  const [selection, setSelection] = useState<SelectionState | null>(null);
  const [composerOpen, setComposerOpen] = useState(false);
  const [quote, setQuote] = useState("");
  const [anchorId, setAnchorId] = useState("");
  const [nickname, setNickname] = useState(initialNickname);
  const [email, setEmail] = useState(initialEmail);
  const [content, setContent] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [toast, setToast] = useState("");
  /** 组件加载时间，用于服务端识别瞬间提交的机器人 */
  const renderedAtRef = useRef(Date.now());

  /** 给正文块级元素分配稳定锚点，便于评论定位 */
  useEffect(() => {
    const root = contentRef.current;
    if (!root) return;
    root
      .querySelectorAll<HTMLElement>(BLOCK_SELECTOR)
      .forEach((block, index) => {
        block.dataset.blockId = `b${index}`;
      });
  }, [html]);

  /** 监听正文内的文字选择 */
  useEffect(() => {
    const root = contentRef.current;
    if (!root) return;

    const updateSelection = () => {
      const sel = window.getSelection();
      if (!sel || sel.isCollapsed || sel.rangeCount === 0) {
        setSelection(null);
        return;
      }
      const range = sel.getRangeAt(0);
      if (!root.contains(range.commonAncestorContainer)) {
        setSelection(null);
        return;
      }

      const text = sel.toString().trim().replace(/\s+/g, " ");
      if (text.length < 2) {
        setSelection(null);
        return;
      }

      const startEl =
        range.startContainer.nodeType === Node.ELEMENT_NODE
          ? (range.startContainer as HTMLElement)
          : range.startContainer.parentElement;
      const block = startEl?.closest<HTMLElement>("[data-block-id]");
      if (!block?.dataset.blockId) {
        setSelection(null);
        return;
      }

      const rect = range.getBoundingClientRect();
      if (rect.width === 0 && rect.height === 0) {
        setSelection(null);
        return;
      }

      setSelection({
        top: Math.max(8, rect.top - 44),
        left: Math.min(
          window.innerWidth - 80,
          Math.max(80, rect.left + rect.width / 2)
        ),
        quote: text.slice(0, 200),
        anchorId: block.dataset.blockId,
      });
    };

    const onMouseUp = () => window.setTimeout(updateSelection, 0);
    const onTouchEnd = () => window.setTimeout(updateSelection, 0);
    const onKeyUp = (event: KeyboardEvent) => {
      if (event.shiftKey) window.setTimeout(updateSelection, 0);
    };
    const hide = () => setSelection(null);

    // 监听整个文档，避免在正文外松开鼠标时漏掉选择
    document.addEventListener("mouseup", onMouseUp);
    document.addEventListener("touchend", onTouchEnd);
    document.addEventListener("keyup", onKeyUp);
    window.addEventListener("scroll", hide, true);
    window.addEventListener("resize", hide);
    return () => {
      document.removeEventListener("mouseup", onMouseUp);
      document.removeEventListener("touchend", onTouchEnd);
      document.removeEventListener("keyup", onKeyUp);
      window.removeEventListener("scroll", hide, true);
      window.removeEventListener("resize", hide);
    };
  }, []);

  /** 关闭评价弹窗 */
  const closeComposer = () => {
    setComposerOpen(false);
    setContent("");
    setError("");
  };

  /** Esc 关闭弹窗 */
  useEffect(() => {
    if (!composerOpen) return;
    const handler = (event: KeyboardEvent) => {
      if (event.key === "Escape") closeComposer();
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [composerOpen]);

  /** 提交段落评价 */
  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!nickname.trim() || !content.trim() || !quote) return;
    if (!isBlogger && !isValidEmail(email)) {
      setError("请填写有效的邮箱");
      return;
    }

    setSubmitting(true);
    setError("");
    try {
      const res = await fetch("/api/comments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          articleSlug,
          nickname: nickname.trim(),
          content: content.trim(),
          renderedAt: renderedAtRef.current,
          ...(!isBlogger ? { email: email.trim() } : {}),
          quote,
          anchorId,
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        setError(data?.error ?? "发布失败，请重试");
        return;
      }

      if (data?.comment) {
        window.dispatchEvent(
          new CustomEvent<Comment>("moon:comment-created", {
            detail: data.comment as Comment,
          })
        );
      }
      window.getSelection()?.removeAllRanges();
      setComposerOpen(false);
      setContent("");
      setQuote("");
      setAnchorId("");
      setToast("段落评价已发布");
      window.setTimeout(() => setToast(""), 2500);
    } catch {
      setError("网络错误，请稍后重试");
    } finally {
      setSubmitting(false);
    }
  };

  /** 多语言：非中文时逐个文本节点翻译，切回中文还原 */
  const { lang, t } = useI18n();
  const originalsRef = useRef(new Map<Text, string>());
  const [translateStatus, setTranslateStatus] = useState<
    "idle" | "loading" | "failed"
  >("idle");

  useEffect(() => {
    originalsRef.current = new Map();
  }, [html]);

  useEffect(() => {
    const root = contentRef.current;
    if (!root) return;
    const originals = originalsRef.current;
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
      acceptNode: (n) =>
        n.parentElement?.closest("pre, code, script, style") ||
        !(n as Text).data.trim()
          ? NodeFilter.FILTER_REJECT
          : NodeFilter.FILTER_ACCEPT,
    });
    while (walker.nextNode()) {
      const node = walker.currentNode as Text;
      if (!originals.has(node)) originals.set(node, node.data);
    }

    let cancelled = false;
    if (lang === "zh") {
      originals.forEach((text, node) => {
        node.data = text;
      });
      setTranslateStatus("idle");
      return;
    }
    setTranslateStatus("loading");
    Promise.all(
      [...originals.entries()].map(async ([node, text]) => {
        const out = await translateText(lang, text);
        if (!cancelled && out !== null) node.data = out;
        return out !== null;
      })
    ).then((results) => {
      if (!cancelled) setTranslateStatus(results.every(Boolean) ? "idle" : "failed");
    });
    return () => {
      cancelled = true;
    };
  }, [lang, html]);

  return (
    <div className="mt-8">
      <p className="mb-3 flex items-center gap-1.5 text-xs text-[color:var(--color-ink-soft)]/50">
        <MessageSquarePlus className="w-3.5 h-3.5" />
        {lang === "zh" ? "选中正文中的文字，即可发表段落评价" : t("selectHint")}
        {translateStatus === "loading" && <span> · {t("translating")}</span>}
        {translateStatus === "failed" && <span> · {t("translateFailed")}</span>}
      </p>

      <div
        ref={contentRef}
        className="article-content"
        dangerouslySetInnerHTML={{ __html: html }}
      />

      {/* 选中文字后的浮动按钮 */}
      {selection && !composerOpen && (
        <button
          type="button"
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => {
            setQuote(selection.quote);
            setAnchorId(selection.anchorId);
            setError("");
            setComposerOpen(true);
            setSelection(null);
          }}
          style={{ top: selection.top, left: selection.left }}
          className="fixed z-[90] -translate-x-1/2 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[var(--color-primary)] text-[var(--color-primary-contrast)] text-xs font-semibold shadow-lg hover:bg-[var(--color-primary-hover)] transition-colors"
        >
          <MessageSquarePlus className="w-3.5 h-3.5" />
          评价这段
        </button>
      )}

      {/* 段落评价弹窗 */}
      {composerOpen && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-4">
          <div
            className="absolute inset-0 bg-[var(--color-onyx)]/40"
            onClick={closeComposer}
          />
          <form
            onSubmit={handleSubmit}
            role="dialog"
            aria-modal="true"
            aria-label="发表段落评价"
            className="relative w-full max-w-lg rounded-2xl border border-[color:var(--color-line)] bg-[var(--color-paper)] p-5 shadow-xl"
          >
            <div className="flex items-start justify-between gap-3 mb-4">
              <h3 className="font-bold">评价这段内容</h3>
              <button
                type="button"
                onClick={closeComposer}
                className="p-1 rounded text-[color:var(--color-ink-soft)]/60 hover:text-[var(--color-primary)]"
                aria-label="关闭"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* 引用预览 */}
            <div className="mb-4 border-l-2 border-[var(--color-primary)] bg-[color:var(--color-line)]/15 px-3 py-2">
              <p className="text-xs italic leading-relaxed text-[color:var(--color-ink-soft)]/80 max-h-16 overflow-hidden">
                “{quote}”
              </p>
            </div>

            {isBlogger ? (
              <div className="mb-3 flex items-center gap-2 text-sm text-[color:var(--color-ink-soft)]/70">
                以
                <span className="text-[10px] px-1.5 py-px rounded-sm bg-[var(--color-accent)] text-[var(--color-onyx)] font-bold">
                  博主
                </span>
                身份评价
              </div>
            ) : (
              <>
                <input
                  type="text"
                  placeholder="你的昵称"
                  value={nickname}
                  onChange={(event) => setNickname(event.target.value)}
                  maxLength={20}
                  required
                  className="w-full mb-3 px-4 py-2 rounded-full bg-transparent border border-[color:var(--color-line)] focus:border-primary outline-none text-sm"
                />
                <input
                  type="email"
                  placeholder="你的邮箱（接收回复通知）"
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  maxLength={254}
                  required
                  className="w-full mb-1 px-4 py-2 rounded-full bg-transparent border border-[color:var(--color-line)] focus:border-primary outline-none text-sm"
                />
                <p className="mb-3 text-xs text-[color:var(--color-ink-soft)]/50">
                  邮箱仅用于接收回复通知，不会公开展示
                </p>
              </>
            )}
            <textarea
              placeholder="写下你对这段内容的想法..."
              value={content}
              onChange={(event) => setContent(event.target.value)}
              maxLength={500}
              rows={4}
              required
              autoFocus
              className="w-full px-3 py-2 rounded-2xl bg-transparent border border-[color:var(--color-line)] focus:border-primary outline-none text-sm resize-none"
            />
            {error && (
              <p className="mt-1 text-xs text-[var(--color-danger)]">{error}</p>
            )}

            <div className="flex items-center justify-between mt-3">
              <span className="text-xs text-[color:var(--color-ink-soft)]/50">
                {content.length}/500
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={closeComposer}
                  className="px-4 py-1.5 rounded-full border border-[color:var(--color-line)] text-xs hover:border-[var(--color-primary)] hover:text-[var(--color-primary)] transition-colors"
                >
                  取消
                </button>
                <button
                  type="submit"
                  disabled={
                    submitting ||
                    !nickname.trim() ||
                    !content.trim() ||
                    !quote ||
                    (!isBlogger && !isValidEmail(email))
                  }
                  className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-full bg-[var(--color-primary)] text-[var(--color-primary-contrast)] text-xs font-semibold hover:bg-[var(--color-primary-hover)] disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
                >
                  <Send className="w-3.5 h-3.5" />
                  {submitting ? "发布中…" : "发布评价"}
                </button>
              </div>
            </div>
          </form>
        </div>
      )}

      {/* 发布成功提示 */}
      {toast && (
        <div
          role="status"
          className="fixed bottom-6 left-1/2 z-[110] -translate-x-1/2 rounded-full bg-[var(--color-onyx)] px-4 py-2 text-xs font-semibold text-white shadow-lg"
        >
          {toast}
        </div>
      )}
    </div>
  );
}
