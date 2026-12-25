/**
 * 文章正文（Client Component）
 * - 渲染富文本正文
 * - 选中正文文字后浮出“评价这段”按钮
 * - 弹窗中填写评价，携带引用文字与段落锚点提交
 */
"use client";
import { contentAction } from "../layout/content-tracking";


import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { MessageSquarePlus, X } from "lucide-react";
import type { Comment } from "@/lib/types";
import { isValidEmail } from "@/lib/utils";
import { CommentForm } from "@/components/comments/comment-form";
import { useCommentIdentity } from "@/components/comments/comment-identity";
import { translateText, useI18n } from "@/lib/i18n";

/** 正文中可被引用的块级元素 */
const BLOCK_SELECTOR =
  "p, h2, h3, h4, h5, h6, blockquote, pre, li, figure, table";

/** 选中文字后浮动按钮的位置与引用信息 */
interface SelectionState {
  first: DOMRect;
  last: DOMRect;
  quote: string;
  anchorId: string;
}

interface ArticleBodyProps {
  /** 正文 HTML */
  html: string;
  /** 文章 slug */
  articleSlug: string;
}

export function ArticleBody({
  html,
  articleSlug,
}: ArticleBodyProps) {
  const [outline,setOutline]=useState<string[]>([]);
  useEffect(()=>{
    const root=contentRef.current;
    if(!root)return;
    const update=()=>setOutline(Array.from(root.querySelectorAll("h2,h3"),h=>h.textContent||""));
    const observer=new MutationObserver(update);
    observer.observe(root,{childList:true,subtree:true,characterData:true});
    const frame=requestAnimationFrame(update);
    return ()=>{observer.disconnect();cancelAnimationFrame(frame)};
  },[html]);
  const contentRef = useRef<HTMLDivElement>(null);
  const actionRef = useRef<HTMLButtonElement>(null);
  const [selection, setSelection] = useState<SelectionState | null>(null);
  const [composerOpen, setComposerOpen] = useState(false);
  const [quote, setQuote] = useState("");
  const [anchorId, setAnchorId] = useState("");
  const dialogRef = useRef<HTMLDialogElement>(null);
  const { nickname, email, isBlogger, remembered, notify, onPublished } = useCommentIdentity();
  const [content, setContent] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [toast, setToast] = useState("");
  /** 组件加载时间，用于服务端识别瞬间提交的机器人 */
  const renderedAtRef = useRef(0);
  useEffect(() => { renderedAtRef.current = Date.now(); }, []);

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

      const lines = Array.from(range.getClientRects()).filter(r => r.width && r.height);
      if (!lines.length) {
        setSelection(null);
        return;
      }

      setSelection({
        first: lines[0],
        last: lines[lines.length - 1],
        quote: text.slice(0, 200),
        anchorId: block.dataset.blockId,
      });
    };

    let timer: number;
    const schedule = (event: Event) => {
      if (event.target instanceof Node && actionRef.current?.contains(event.target)) return;
      window.clearTimeout(timer);
      timer = window.setTimeout(updateSelection, 0);
    };
    const onKeyUp = (event: KeyboardEvent) => {
      if (event.shiftKey) schedule(event);
    };
    const hide = () => setSelection(null);

    // 监听整个文档，避免在正文外松开鼠标时漏掉选择
    document.addEventListener("mouseup", schedule);
    document.addEventListener("touchend", schedule);
    document.addEventListener("keyup", onKeyUp);
    window.addEventListener("scroll", hide, true);
    window.addEventListener("resize", hide);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("mouseup", schedule);
      document.removeEventListener("touchend", schedule);
      document.removeEventListener("keyup", onKeyUp);
      window.removeEventListener("scroll", hide, true);
      window.removeEventListener("resize", hide);
    };
  }, []);

  // 使用视口坐标，避开正文入场动画产生的局部定位上下文。
  useLayoutEffect(() => {
    const button = actionRef.current;
    if (!button || !selection) return;
    const { first, last } = selection;
    const gap = 6;
    const edge = 8;
    const header = document.querySelector("[data-home-header]");
    const minTop = (header?.getBoundingClientRect().bottom ?? 0) + gap;
    const above = first.top - button.offsetHeight - gap;
    const anchor = above >= minTop ? first : last;
    const top = above >= minTop ? above : last.bottom + gap;
    const left = anchor.left + (anchor.width - button.offsetWidth) / 2;
    button.style.top = `${Math.max(minTop, Math.min(top, innerHeight - button.offsetHeight - edge))}px`;
    button.style.left = `${Math.max(edge, Math.min(left, document.documentElement.clientWidth - button.offsetWidth - edge))}px`;
  }, [selection]);

  /** 关闭评价弹窗 */
  const closeComposer = () => {
    setComposerOpen(false);
    setContent("");
    setError("");
  };

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!composerOpen || !dialog) return;
    dialog.showModal();
    dialog.querySelector("textarea")?.focus({preventScroll:true});
    return () => dialog.close();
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
          notify, renderedAt: renderedAtRef.current,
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
        contentAction(articleSlug,"comment");
        onPublished(data.comment, !!data.pending);
        if (!data.pending) window.dispatchEvent(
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
      if (remembered && isBlogger) {
        setToast("段落评价已发布");
        window.setTimeout(() => setToast(""), 2500);
      }
    } catch {
      setError("网络错误，请稍后重试");
    } finally {
      setSubmitting(false);
    }
  };

  /** 多语言：非中文时逐个文本节点翻译，切回中文还原 */
  const { lang } = useI18n();
  const originalsRef = useRef(new Map<Text, string>());

  useEffect(() => {
    originalsRef.current = new Map();
  }, [html]);

  useEffect(() => {
    const root = contentRef.current;
    if (!root) return;
    const originals = originalsRef.current;
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
      acceptNode: (n) =>
        n.parentElement?.closest('pre, code, script, style, kbd, samp, .chapter-nav, [translate="no"]') ||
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
      return;
    }
    originals.forEach((text, node) => {
      node.data = text;
      void translateText(lang, text).then(out => {
        if (!cancelled && out !== null) node.data = out;
      });
    });
    return () => {
      cancelled = true;
    };
  }, [lang, html]);

  return (
    <div className="mt-6">
      {outline.length>1 && <details className="mb-8">
        <summary className="font-display font-black text-xl cursor-pointer"><span className="marker-title">目录</span></summary>
        <nav aria-label="文章目录" className="grid justify-items-start mt-4 gap-3">{outline.map((title,i)=>
          <button key={i} className="font-bold text-left motion-safe:hover:translate-x-2 transition-transform"
            onClick={()=>contentRef.current?.querySelectorAll("h2,h3")[i]?.scrollIntoView({block:"start",behavior:matchMedia("(prefers-reduced-motion: reduce)").matches?"instant":"smooth"})}>{String(i+1).padStart(2,"0")}　{title}</button>)}</nav>
      </details>}
      <div
        ref={contentRef}
        className="article-content"
        dangerouslySetInnerHTML={{ __html: html }}
      />

      {/* 选中文字后的浮动按钮 */}
      {selection && !composerOpen && createPortal(
        <button
          ref={actionRef}
          type="button"
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => {
            setQuote(selection.quote);
            setAnchorId(selection.anchorId);
            setError("");
            setComposerOpen(true);
            setSelection(null);
          }}
          className="fixed z-[90] reaction-button reaction-submit"
        >
          <MessageSquarePlus size={20} />
          评价这段
        </button>,
        document.body
      )}

      {/* 段落评价弹窗 */}
      {composerOpen && (
        <dialog ref={dialogRef} className="paragraph-dialog" aria-labelledby="paragraph-heading"
          onCancel={closeComposer} onClick={event=>{if(event.target===event.currentTarget)closeComposer()}}>
          <div className="paragraph-content">
            <div className="discussion-bar">
              <h2 id="paragraph-heading" className="font-display text-2xl font-black">评价这段内容</h2>
              <button type="button" onClick={closeComposer} className="reaction-button" aria-label="关闭">
                <X size={21} />
              </button>
            </div>
            <blockquote>{quote}</blockquote>
            <CommentForm paragraph value={content} onChange={setContent} onSubmit={handleSubmit}
              submitting={submitting} error={error} onCancel={closeComposer} />
          </div>
        </dialog>
      )}

      {/* 发布成功提示 */}
      {toast && (
        <div
          role="status"
          className="fixed bottom-6 left-1/2 z-[110] -translate-x-1/2 bg-onyx px-4 py-3 text-sm font-bold text-accent"
        >
          {toast}
        </div>
      )}
    </div>
  );
}
