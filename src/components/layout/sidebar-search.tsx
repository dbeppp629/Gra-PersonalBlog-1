/**
 * 侧边栏内联搜索组件（Client Component）
 *
 * 不跳转新页面：输入关键词后直接在侧边栏内展示匹配结果
 * 支持标题、摘要、标签的模糊匹配，点击结果跳转对应文章
 */
"use client";

import { useMemo, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Search, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { TranslatedText, useI18n } from "@/lib/i18n";

/** 可搜索文章的最小数据结构（由服务端序列化传入） */
export interface SearchableArticle {
  slug: string;
  title: string;
  excerpt: string;
  tags: string[];
  date: string;
}

export function SidebarSearch({ articles }: { articles: SearchableArticle[] }) {
  const [query, setQuery] = useState("");
  const { t } = useI18n();
  const [focused, setFocused] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  // 实时匹配：标题 > 标签 > 摘要
  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return [];
    return articles
      .filter(
        (a) =>
          a.title.toLowerCase().includes(q) ||
          a.tags.some((t) => t.toLowerCase().includes(q)) ||
          a.excerpt.toLowerCase().includes(q)
      )
      .slice(0, 6); // 最多展示 6 条，避免撑爆侧边栏
  }, [query, articles]);

  /** 选中结果后清空输入并收起结果 */
  const handlePick = () => {
    setQuery("");
    inputRef.current?.blur();
  };

  /** 当前路径（工作台/编辑器下点击结果改为对应操作） */
  const pathname = usePathname();
  const router = useRouter();

  /**
   * 点击搜索结果：
   * - 新建文章页：打开该文章的编辑界面
   * - 工作台：页面内打开编辑窗口
   * - 博客页面：跳转文章详情
   */
  const handleResultClick = (e: React.MouseEvent, slug: string) => {
    e.preventDefault();
    if (pathname?.startsWith("/studio/editor")) {
      router.push(`/studio/editor?slug=${encodeURIComponent(slug)}`);
    } else if (pathname?.startsWith("/studio")) {
      window.dispatchEvent(
        new CustomEvent("moon:open-article", { detail: { slug } })
      );
    } else {
      router.push(`/articles/${slug}`);
    }
    handlePick();
  };

  const showResults = focused && query.trim().length > 0;

  return (
    <div className="relative">
      {/* 搜索输入框 */}
      <div className="sidebar-search-box flex items-center gap-2 px-4 py-2 rounded-full border border-[color:var(--color-line)] bg-[var(--color-paper)] focus-within:border-[var(--color-primary)] transition-colors">
        <Search className="w-3.5 h-3.5 text-[color:var(--color-ink-soft)]/50 flex-shrink-0" />
        <input
          ref={inputRef}
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onFocus={() => setFocused(true)}
          // 延迟收起，保证点击结果链接先生效
          onBlur={() => setTimeout(() => setFocused(false), 150)}
          placeholder={t("searchPlaceholder")}
          className="w-full bg-transparent outline-none text-sm placeholder:text-[color:var(--color-ink-soft)]/40"
        />
        {query && (
          <button
            onClick={() => setQuery("")}
            className="text-[color:var(--color-ink-soft)]/40 hover:text-[var(--color-primary)]"
            aria-label="清空"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        )}
      </div>

      {/* 内联搜索结果：直接渲染在侧边栏内 */}
      {showResults && (
        <div className="mt-2 rounded-2xl border border-[color:var(--color-line)] bg-[var(--color-paper)] overflow-hidden">
          {results.length === 0 ? (
            <p className="px-3 py-3 text-xs text-[color:var(--color-ink-soft)]/60">
              没有找到「{query}」相关的文章
            </p>
          ) : (
            <ul className="divide-y divide-[color:var(--color-line)]">
              {results.map((a) => (
                <li key={a.slug}>
                  <Link
                    href={`/articles/${a.slug}`}
                    // 阻止鼠标按下时搜索框提前失焦，避免结果列表在 click 前收起
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={(e) => handleResultClick(e, a.slug)}
                    className="group block px-3 py-2.5"
                  >
                    <div className="text-sm font-medium leading-snug text-[color:var(--color-ink-soft)] group-hover:text-[var(--color-primary)] transition-colors">
                      <TranslatedText text={a.title} />
                    </div>
                    <div className="flex flex-wrap gap-1 mt-1">
                      {a.tags.slice(0, 3).map((tag) => (
                        <span
                          key={tag}
                          className={cn(
                            "text-[10px] px-1.5 py-px border border-[color:var(--color-line)] rounded-sm",
                            tag.toLowerCase().includes(query.toLowerCase()) &&
                              "bg-[var(--color-accent)] border-[var(--color-accent)]"
                          )}
                        >
                          {tag}
                        </span>
                      ))}
                    </div>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
