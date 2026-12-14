"use client";

/**
 * 站点智能体：点击侧栏月亮图标打开对话面板
 */
import Link from "next/link";
import { useEffect, useRef, useState, type ReactNode } from "react";

interface Message {
  role: "user" | "assistant";
  content: string;
}

const GREETING: Message = {
  role: "assistant",
  content:
    "你好，我是 Moon 的站点智能体。可以问我这里有哪些文章、内容讲了什么，或者网站有哪些功能。",
};
const SUGGESTIONS = [
  "详细讲讲最新一篇文章",
  "怎么搜索或按标签找文章？",
  "怎样发表评论或发表段落批注？",
];

/** 把回复中的 /articles/xxx 路径渲染为站内链接 */
function renderReply(text: string, onNavigate: () => void) {
  return text.split(/(\/articles\/[\w-]+)/g).map((part, i) =>
    /^\/articles\/[\w-]+$/.test(part) ? (
      <Link key={i} href={part} onClick={onNavigate} className="agent-link">
        {part}
      </Link>
    ) : (
      part
    )
  );
}

export function AssistantLauncher({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState<Message[]>([GREETING]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const listRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    inputRef.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight });
  }, [messages, loading, open]);

  const send = async (text: string) => {
    const content = text.trim();
    if (!content || loading) return;
    const next = [...messages, { role: "user" as const, content }];
    setMessages(next);
    setInput("");
    setError("");
    setLoading(true);
    try {
      const res = await fetch("/api/assistant", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          messages: next.filter((m) => m !== GREETING),
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.reply) {
        throw new Error(data?.error || "请求失败，请稍后再试");
      }
      setMessages([...next, { role: "assistant", content: data.reply }]);
    } catch (e) {
      setError(e instanceof Error ? e.message : "请求失败，请稍后再试");
    } finally {
      setLoading(false);
    }
  };

  return (
    <>
      <button
        type="button"
        className="home-profile-trigger"
        aria-label="打开站点智能体"
        aria-haspopup="dialog"
        onClick={() => setOpen(true)}
      >
        {children}
        <span className="home-profile-hint">点击唤醒网站助手</span>
      </button>
      {open && (
        <div className="agent-panel" role="dialog" aria-label="网站助手">
          <div className="agent-head">
            <strong>网站助手</strong>
            <span>
              <button
                type="button"
                onClick={() => {
                  setMessages([GREETING]);
                  setError("");
                }}
              >
                清空
              </button>
              <button type="button" aria-label="关闭" onClick={() => setOpen(false)}>
                关闭
              </button>
            </span>
          </div>
          <div className="agent-list" ref={listRef}>
            {messages.map((m, i) => (
              <p key={i} className={`agent-msg agent-${m.role}`}>
                {m.role === "assistant"
                  ? renderReply(m.content, () => setOpen(false))
                  : m.content}
              </p>
            ))}
            {messages.length === 1 && (
              <div className="agent-suggest">
                {SUGGESTIONS.map((s) => (
                  <button key={s} type="button" onClick={() => send(s)}>
                    {s}
                  </button>
                ))}
              </div>
            )}
            {loading && <p className="agent-msg agent-assistant">思考中…</p>}
            {error && <p className="agent-error">{error}</p>}
          </div>
          <form
            className="agent-form"
            onSubmit={(e) => {
              e.preventDefault();
              send(input);
            }}
          >
            <input
              ref={inputRef}
              value={input}
              maxLength={500}
              onChange={(e) => setInput(e.target.value)}
              placeholder="问问这个网站…"
            />
            <button type="submit" disabled={loading || !input.trim()}>
              发送
            </button>
          </form>
        </div>
      )}
    </>
  );
}
