"use client";

/**
 * 站点智能体：点击侧栏月亮图标打开对话面板
 */
import { usePathname } from "next/navigation";
import Link from "next/link";
import { flyIcon } from "../motion/feedback";
import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";

interface Message {
  role: "user" | "assistant";
  content: string;
}

const GREETING: Message = {
  role: "assistant",
  content:
    "你好，我是 Moon 的站点助手。可以聊文章，也可以帮你从「关于我」里挑电影、找游戏、选歌或找网站。",
};
const SUGGESTIONS = [
  "详细讲讲最新一篇文章",
  "从分享里看，博主有哪些兴趣？",
  "怎么搜索或按标签找文章？",
  "怎样发表评论或发表段落批注？",
];
const ABOUT_SUGGESTIONS = [
  "推荐两部博主看过的高分作品",
  "有哪些适合周末玩的 Switch 游戏？",
  "想在夜里听歌，唱片架里有什么推荐？",
  "网络集里有哪些设计工具？",
  "最近的照片和视频记录了什么？",
];

function renderReply(text: string, onNavigate: () => void) {
  return text.split(/(\/(?:articles\/[\w-]+|about\b(?:\?share=[\w-]+)?))/g).map((part, i) => {
    if (i % 2 === 0) return part;
    const label = part === "/about" ? "关于我" : part.startsWith("/about?") ? "查看分享" : "阅读文章";
    return <Link key={i} href={part} onClick={onNavigate} className="agent-link">{label}</Link>;
  });
}

const OpenAssistant = createContext<() => void>(() => {});

function MoonCover() {
  return (
    <svg viewBox="0 0 204 204" className="moon-cover assistant-mark" aria-hidden="true">
      <circle cx="102" cy="102" r="99" fill="var(--color-accent)" stroke="var(--color-onyx)" strokeWidth="5"/>
      <path fill="var(--color-onyx)"
        d="M102 33 C63 33 33 64 33 104 S64 175 102 175 C140 175 171 144 171 105
           C156 130 124 136 104 117 A21 21 0 0 0 86 81 Q82 54 102 33Z"/>
      <g className="ai-eyes" fill="var(--color-mist)">
        <circle cx="67" cy="99" r="9.5"/>
        <circle cx="95" cy="99" r="9.5"/>
      </g>
      <path className="ai-spark" fill="var(--color-primary)"
        d="M140 38 147 61 170 68 147 75 140 98 133 75 111 68 133 61Z"/>
    </svg>
  );
}

export function AssistantLauncher({ placement }: { placement: "profile" | "floating" }) {
  const open = useContext(OpenAssistant);
  const profile = placement === "profile";

  return (
    <button type="button" aria-haspopup="dialog" aria-label="打开网站 AI 助手"
      className={profile ? "home-profile-trigger" : "floating-assistant"}
      onClick={open}>
      <span className="home-profile-art" aria-hidden="true">
        <MoonCover />
      </span>
      {profile && <span className="home-profile-hint">网站助手</span>}
    </button>
  );
}

export function AssistantProvider({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  if (pathname.startsWith("/studio")) return <>{children}</>;
  return <PublicAssistant>{children}</PublicAssistant>;
}

function FloatingAssistant({ open }: { open: boolean }) {
  const path = usePathname();
  useEffect(() => {
    if (path !== "/" || open) return;
    const button = document.querySelector<HTMLElement>(".floating-assistant");
    const origin = document.querySelector<HTMLElement>("main aside .home-profile-trigger");
    const art = origin?.querySelector<HTMLElement>(".home-profile-art");
    if (!button || !origin || !art) return;
    let flight: Animation | undefined;
    let docked: boolean | undefined;
    const observer = new IntersectionObserver(([entry]) => {
      const rect = art.getBoundingClientRect();
      const next = entry.intersectionRatio < .88 || !rect.width;
      if (next === docked) return;
      const animate = docked !== undefined && rect.width && rect.top < innerHeight;
      docked = next;
      flight?.cancel();
      origin.inert = next;
      origin.toggleAttribute("data-docked", next);
      button.hidden = !next && !animate;
      if (!animate) return;
      const dock = button.getBoundingClientRect();
      button.hidden = !next;
      flight = next ? flyIcon(button, rect, dock) : flyIcon(art, dock, rect);
    }, { rootMargin: "-68px 0px 0px 0px", threshold: .88 });
    observer.observe(origin);
    return () => {
      observer.disconnect();
      flight?.cancel();
      origin.inert = false;
      origin.removeAttribute("data-docked");
      button.hidden = false;
    };
  }, [path, open]);
  return open ? null : <AssistantLauncher placement="floating" />;

}

function PublicAssistant({ children }: { children: ReactNode }) {
  const onAbout = usePathname() === "/about";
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
    const dismiss = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", dismiss);
    return () => window.removeEventListener("keydown", dismiss);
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
          shelf: onAbout ? document.querySelector<HTMLElement>(".about-board .about-content")?.dataset.filter : undefined,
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
      <OpenAssistant.Provider value={() => setOpen(true)}>
        {children}
        <FloatingAssistant open={open} />
      </OpenAssistant.Provider>
      {open && (
        <div className="agent-panel" role="dialog" aria-label="网站助手">
          <div className="agent-head" data-thinking={loading || undefined} data-replied={(!loading && messages.at(-1)?.role === "assistant" && messages.length > 1) || undefined}>
            <strong><MoonCover />网站助手</strong>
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
                {(onAbout ? ABOUT_SUGGESTIONS : SUGGESTIONS).map((s) => (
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
