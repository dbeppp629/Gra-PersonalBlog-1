/**
 * Emoji 态度表达组件
 * - 真实后端存储（article_emojis 表），原子 +1
 * - 按钮旁标注当前该表情的总人次
 * - 同一浏览器同一表情只允许点一次（防重复刷数，换表情可叠加）
 */
"use client";

import { useEffect, useState } from "react";
import { cn } from "@/lib/utils";
import { burst } from "@/components/motion/burst";

const EMOJI_OPTIONS = [
  { emoji: "👍", label: "赞" },
  { emoji: "❤️", label: "喜欢" },
  { emoji: "😂", label: "有趣" },
  { emoji: "🤔", label: "思考" },
  { emoji: "😢", label: "感动" },
  { emoji: "🔥", label: "精彩" },
];

interface ArticleEmojisProps {
  articleSlug: string;
}

/** 标记已点过的 localStorage key */
const votedKey = (slug: string) => `emoji_voted_${slug}`;

export function EmojiRate({ articleSlug }: ArticleEmojisProps) {
  const [counts, setCounts] = useState<Record<string, number>>({});
  /** 用户对哪些 emoji 已经投过（本次浏览里） */
  const [voted, setVoted] = useState<Set<string>>(new Set());
  const [loading, setLoading] = useState(true);

  // 加载初始数据
  useEffect(() => {
    let cancelled = false;
    // 恢复"本次浏览已点过"的记录
    try {
      const raw = localStorage.getItem(votedKey(articleSlug));
      if (raw) setVoted(new Set(JSON.parse(raw) as string[]));
    } catch {
      /* 忽略 */
    }

    fetch(`/api/emojis?slug=${encodeURIComponent(articleSlug)}`, {
      cache: "no-store",
    })
      .then((r) => r.json())
      .then((data) => {
        if (!cancelled && data?.emojis) setCounts(data.emojis);
      })
      .finally(() => !cancelled && setLoading(false));

    return () => {
      cancelled = true;
    };
  }, [articleSlug]);

  const handleVote = async (emoji: string) => {
    if (loading) return;

    const already = voted.has(emoji);
    const delta = already ? -1 : +1;

    // 乐观更新
    setCounts((prev) => ({ ...prev, [emoji]: Math.max(0, (prev[emoji] ?? 0) + delta) }));
    const newVoted = new Set(voted);
    if (already) newVoted.delete(emoji);
    else newVoted.add(emoji);
    setVoted(newVoted);
    try {
      localStorage.setItem(
        votedKey(articleSlug),
        JSON.stringify([...newVoted])
      );
    } catch {
      /* 忽略 storage 错误 */
    }

    try {
      const res = await fetch("/api/emojis", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ slug: articleSlug, emoji, delta }),
      });
      if (!res.ok) {
        // 服务端失败：回滚
        setCounts((prev) => ({ ...prev, [emoji]: Math.max(0, (prev[emoji] ?? 0) - delta) }));
        const rollback = new Set(voted);
        setVoted(rollback);
        try {
          localStorage.setItem(
            votedKey(articleSlug),
            JSON.stringify([...rollback])
          );
        } catch { /* 忽略 */ }
      } else {
        const data = await res.json();
        if (data?.emojis) setCounts(data.emojis);
      }
    } catch {
      // 网络错误：回滚
      setCounts((prev) => ({ ...prev, [emoji]: Math.max(0, (prev[emoji] ?? 0) - delta) }));
      const rollback = new Set(voted);
      setVoted(rollback);
      try {
        localStorage.setItem(
          votedKey(articleSlug),
          JSON.stringify([...rollback])
        );
      } catch { /* 忽略 */ }
    }
  };

  return (
    <div className="flex flex-wrap items-center justify-center gap-2">
      {EMOJI_OPTIONS.map(({ emoji, label }) => {
        const count = counts[emoji] ?? 0;
        const votedThis = voted.has(emoji);
        const totalAll = Object.values(counts).reduce((a, b) => a + b, 0);
        // 百分比（相对全文章总人次），用于彩色背景条的宽度
        const pct =
          totalAll > 0 ? Math.round((count / totalAll) * 100) : 0;

        return (
          <button
            key={emoji}
            onClick={(e) => {
              if (!votedThis) burst(e.currentTarget, emoji);
              handleVote(emoji);
            }}
            title={votedThis ? `已点过 ${label}，再次点击取消` : label}
            className={cn(
              "relative inline-flex items-center gap-2 rounded-full px-4 py-2.5 transition-all duration-200",
              "overflow-hidden",
              votedThis
                ? "bg-[var(--color-accent)]"
                : "bg-[color:var(--color-ink)]/[0.06] hover:-translate-y-0.5 hover:bg-[var(--color-accent)]/60"
            )}
          >
            {/* 彩色背景条（按该表情占比） */}
            {count > 0 && (
              <span
                className="pointer-events-none absolute inset-y-0 left-0 bg-[var(--color-primary)]/15"
                style={{ width: `${Math.max(8, pct)}%` }}
              />
            )}
            <span className="relative text-2xl leading-none">{emoji}</span>
            <span
              className={cn(
                "relative text-sm font-black tabular-nums",
                votedThis
                  ? "text-[var(--color-onyx)]"
                  : "text-[color:var(--color-ink-soft)]/70"
              )}
            >
              {count}
            </span>
          </button>
        );
      })}
    </div>
  );
}
