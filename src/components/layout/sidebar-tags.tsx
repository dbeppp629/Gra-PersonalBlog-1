/**
 * 侧边栏标签筛选（客户端组件）
 * 点击标签不跳转页面，直接在标签下方内联展示该标签下的文章列表；
 * 再次点击同一标签取消筛选。
 * 仪表盘页面点击结果不跳转，派发事件在页面内打开编辑窗口（与搜索/时间轴行为一致）。
 */
"use client";

import { useMemo, useState } from "react";
import { SidebarResults } from "./sidebar-results";
import type { SearchableArticle } from "./sidebar-search";

interface SidebarTagsProps {
  /** 标签名列表（服务端传入） */
  tags: string[];
  /** 可筛选的文章最小数据 */
  articles: SearchableArticle[];
}

const designs = ["ink","frame","highlight","stripe","stamp","frame","offset","fold"];
// 保留首版的主题配色，其余标签按名称选版，增删或排序不会使邻居换色。
const originals = new Map(Object.entries({
  随笔:"ink", 周末:"frame", 海边:"highlight", 城市:"frame", 夜行:"stamp",
  设计:"frame", 手作:"highlight", 声音:"frame", 日常:"stamp", 阅读:"frame"
}));

function motif(tag: string) {
  if (/电影|影视|影院|cinema|^film$/i.test(tag)) return "film";
  if (/摄影|相机|拍照|photo/i.test(tag)) return "photo";
  if (/音乐|唱片|歌曲|music/i.test(tag)) return "record";
  if (/旅行|旅游|出游|travel/i.test(tag)) return "ticket";
  let hash = 0;
  for (const char of tag.normalize("NFKC").toLowerCase()) {
    hash = (Math.imul(hash, 31) + char.codePointAt(0)!) >>> 0;
  }
  return originals.get(tag) ?? designs[((hash ^ (hash >>> 8)) >>> 0) % designs.length];
}

export function SidebarTags({ tags, articles }: SidebarTagsProps) {
  /** 当前选中的标签（null = 未筛选） */
  const [active, setActive] = useState<string | null>(null);

  // 只调整字号，不改变侧栏原有的阅读顺序。
  const featured = useMemo(() => {
    const counts = new Map<string, number>();
    for (const article of articles) {
      for (const tag of new Set(article.tags)) counts.set(tag, (counts.get(tag) ?? 0) + 1);
    }
    return new Set(tags.filter(tag => (counts.get(tag) ?? 0) > 1)
      .sort((a, b) => (counts.get(b) ?? 0) - (counts.get(a) ?? 0))
      .slice(0, Math.ceil(tags.length / 5)));
  }, [tags, articles]);

  /** 命中当前标签的文章 */
  const filtered = active
    ? articles.filter((a) => a.tags.includes(active))
    : [];

  return (
    <div>
      {/* 标签云：点击即筛选，选中标签使用主题色 */}
      <div className="sidebar-tags">
        {tags.map((tag) => (
          <button
            key={tag}
            aria-pressed={active === tag}
            onClick={() => setActive(active === tag ? null : tag)}
            type="button"
            className="article-tag"
            data-motif={motif(tag)}
            data-featured={featured.has(tag) || undefined}
          >
            <span>{tag}</span>
          </button>
        ))}
      </div>

      {/* 筛选结果：内联展示在标签下方 */}
      {active && <SidebarResults key={active} kind="tag" tag={active} articles={filtered} />}
    </div>
  );
}
