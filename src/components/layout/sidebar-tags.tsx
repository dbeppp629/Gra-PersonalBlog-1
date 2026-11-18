/**
 * 侧边栏标签筛选（客户端组件）
 * 点击标签不跳转页面，直接在标签下方内联展示该标签下的文章列表；
 * 再次点击同一标签取消筛选。
 * 仪表盘页面点击结果不跳转，派发事件在页面内打开编辑窗口（与搜索/时间轴行为一致）。
 */
"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { cn } from "@/lib/utils";
import type { SearchableArticle } from "./sidebar-search";

interface SidebarTagsProps {
  /** 标签名列表（服务端传入） */
  tags: string[];
  /** 可筛选的文章最小数据 */
  articles: SearchableArticle[];
}

export function SidebarTags({ tags, articles }: SidebarTagsProps) {
  /** 当前选中的标签（null = 未筛选） */
  const [active, setActive] = useState<string | null>(null);
  const pathname = usePathname();
  const router = useRouter();

  /** 命中当前标签的文章 */
  const filtered = active
    ? articles.filter((a) => a.tags.includes(active))
    : [];

  return (
    <div>
      {/* 标签云：点击即筛选，选中标签用柠檬黄高亮 */}
      <div className="flex flex-wrap gap-1.5">
        {tags.map((tag) => (
          <button
            key={tag}
            onClick={() => setActive(active === tag ? null : tag)}
            className={cn(
              "inline-block px-2 py-0.5 text-xs rounded-sm border transition-colors",
              active === tag
                ? "bg-[var(--color-accent)] border-[var(--color-accent)] text-[var(--color-onyx)] font-semibold"
                : "border-[color:var(--color-line)] text-[color:var(--color-ink-soft)] hover:bg-[var(--color-ink)] hover:text-white hover:border-[var(--color-ink)]"
            )}
          >
            {tag}
          </button>
        ))}
      </div>

      {/* 筛选结果：内联展示在标签下方 */}
      {active && (
        <div className="mt-3 rounded-md border border-[color:var(--color-line)] bg-[var(--color-paper)] overflow-hidden">
          <div className="px-3 py-1.5 text-[10px] uppercase tracking-wider font-bold text-[var(--color-ink)] border-b border-[color:var(--color-line)]">
            {active} · {filtered.length} 篇
          </div>
          {filtered.length === 0 ? (
            <p className="px-3 py-3 text-xs text-[color:var(--color-ink-soft)]/60">
              该标签下暂无文章
            </p>
          ) : (
            <ul className="divide-y divide-[color:var(--color-line)]">
              {filtered.map((a) => (
                <li key={a.slug}>
                  <Link
                    href={`/articles/${a.slug}`}
                    onClick={(e) => {
                      // 新建文章页：打开该文章的编辑界面
                      if (pathname?.startsWith("/studio/editor")) {
                        e.preventDefault();
                        router.push(
                          `/studio/editor?slug=${encodeURIComponent(a.slug)}`
                        );
                        return;
                      }
                      // 工作台：不跳转，在页面内打开编辑窗口
                      if (pathname?.startsWith("/studio")) {
                        e.preventDefault();
                        window.dispatchEvent(
                          new CustomEvent("moon:open-article", { detail: { slug: a.slug } })
                        );
                      }
                    }}
                    className="group block px-3 py-2.5"
                  >
                    <div className="text-sm font-medium leading-snug text-[color:var(--color-ink-soft)] group-hover:text-[var(--color-primary)] transition-colors">
                      {a.title}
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
