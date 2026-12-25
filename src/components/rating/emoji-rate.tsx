/**
 * Emoji 态度表达组件
 * - 真实后端存储（article_emojis 表），原子 +1
 * - 按钮旁标注当前该表情的总人次
 * - 支持多选，再次点击取消
 */
"use client";
import { ChangingCount } from "@/components/motion/feedback";
import { contentAction } from "../layout/content-tracking";


import { useEffect, useState } from "react";

import { burst } from "@/components/motion/burst";

import { reactions, ReactionMark } from "./reactions";

interface ArticleEmojisProps {
  articleSlug: string;
}

/** 标记已点过的 localStorage key */
const votedKey = (slug: string) => `emoji_voted_${slug}`;

export function EmojiRate({ articleSlug }: ArticleEmojisProps) {
  const [counts, setCounts] = useState<Record<string, number>>({});
  /** 用户对哪些 emoji 已经投过（本次浏览里） */
  const [voted, setVoted] = useState<Set<string>>(new Set());
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  // 加载初始数据
  useEffect(() => {
    let cancelled = false;
    // 恢复"本次浏览已点过"的记录
    let initial = new Set<string>();
    try {
      const raw = localStorage.getItem(votedKey(articleSlug));
      if (raw) initial = new Set(JSON.parse(raw) as string[]);
    } catch {
      /* 忽略 */
    }

    fetch(`/api/emojis?slug=${encodeURIComponent(articleSlug)}`, {
      cache: "no-store",
    })
      .then((r) => r.json())
      .then((data) => {
        if (!cancelled && data?.emojis) { setCounts(data.emojis); initial = new Set<string>(data.voted); }
      })
      .catch(() => { /* 统计不可用时仍显示本地投票 */ })
      .finally(() => {
        if (cancelled) return;
        setVoted(initial);
        setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [articleSlug]);

  const handleVote = async (emoji: string) => {
    if (loading) return;

    setError("");
    setLoading(true);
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
      if (!res.ok) throw new Error();
      const data = await res.json();
      if(delta>0)contentAction(articleSlug,"like");
      if (data?.emojis) setCounts(data.emojis);
    } catch {
      setError("表态未能保存，请重试。");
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
    setLoading(false);
  };

  const total = Object.values(counts).reduce((sum, count) => sum + count, 0);
  return (
    <div className="article-reactions" role="group" aria-label="文章表情">
      {reactions.map(({ emoji, label }) => {
        const count = counts[emoji] ?? 0;
        const selected = voted.has(emoji);
        const percentage = total ? Math.round(count / total * 100) : 0;
        return (
          <button
            key={emoji}
            type="button"
            disabled={loading}
            aria-pressed={selected}
            aria-label={`${label}，${count} 次`}
            title={`${label} · ${percentage}%${selected ? "，再次点击取消" : ""}`}
            className="reaction-button"
            onClick={(e) => {
              if (!selected) burst(e.currentTarget, emoji);
              handleVote(emoji);
            }}
          >
            <span><ReactionMark emoji={emoji}/></span>
            <ChangingCount value={count} />
          </button>
        );
      })}
      {error && <span role="alert">{error}</span>}
    </div>
  );
}
