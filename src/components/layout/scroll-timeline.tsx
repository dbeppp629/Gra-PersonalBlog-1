/**
 * 滚动同步时间轴组件（Client Component）
 *
 * 核心逻辑：
 * 1. 挂载后扫描页面中所有带 data-article-slug 的文章卡片 DOM
 * 2. 用 IntersectionObserver 监听卡片可见性，得到"当前正在阅读"的文章
 * 3. 时间轴高亮对应条目，并自动把该条目滚动到时间轴容器可视区内
 *
 * 若页面没有文章卡片（如文章详情页），则回退为展示服务端传入的最新文章静态列表
 */
"use client";

import { useEffect, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import Link from "next/link";
import { Trash2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { TranslatedText } from "@/lib/i18n";

/** 时间轴条目 */
interface TimelineEntry {
  slug: string;
  title: string;
  date: string;
}

/**
 * @param fallback 无卡片页面上展示的静态最新文章
 */
export function ScrollTimeline({ fallback }: { fallback: TimelineEntry[] }) {
  const pathname = usePathname();
  const router = useRouter();
  /** 博主工作台/编辑器：仅按当前编辑状态高亮，不做滚动跟随 */
  const isDashboard = pathname?.startsWith("/studio");
  /** 新建文章页：时间轴用于切换要编辑的文章 */
  const isEditor = pathname?.startsWith("/studio/editor");
  /** 从页面 DOM 扫描出的条目；为空表示当前页面没有文章列表 */
  const [entries, setEntries] = useState<TimelineEntry[]>([]);
  /** 当前滚动到的文章 slug */
  const [activeSlug, setActiveSlug] = useState<string>("");
  /** 博主页当前在内联编辑窗口中打开的文章 */
  const [dashboardActiveSlug, setDashboardActiveSlug] = useState<string | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const itemRefs = useRef<Map<string, HTMLAnchorElement>>(new Map());
  /** 最近一次扫描到的条目（供滚动到底部的兜底逻辑使用） */
  const listRef = useRef<TimelineEntry[]>([]);
  /**
   * 上一次扫描到的卡片签名（slug 序列）
   * 必须跨路由保留：详情页没有卡片时签名为空串，
   * 若与列表页的签名比较用 effect 内局部变量，会因两者都"重置"而漏掉这次扫描，
   * 导致残留列表页的条目和"滚动到底部高亮最后一篇"的兜底逻辑继续生效
   */
  const lastSigRef = useRef("");

  // 路由变化时重新扫描页面文章卡片
  useEffect(() => {
    let observer: IntersectionObserver | null = null;
    /** DOM 变化后的防抖定时器 */
    let mutationTimer: ReturnType<typeof setTimeout> | null = null;

    /** 扫描 DOM，构建时间轴条目并重建可见性监听 */
    const scan = () => {
      const cards = document.querySelectorAll<HTMLElement>("[data-article-slug]");

      // 签名对比：卡片集合没变（比如只是时间轴自身重渲染）就直接跳过，避免重复建观察者
      const sig = Array.from(cards)
        .map((c) => c.dataset.articleSlug ?? "")
        .join("|");
      if (sig === lastSigRef.current) return;
      lastSigRef.current = sig;

      const list: TimelineEntry[] = [];
      cards.forEach((card) => {
        const slug = card.dataset.articleSlug;
        const title = card.dataset.articleTitle;
        const date = card.dataset.articleDate;
        if (slug && title && date) list.push({ slug, title, date });
      });
      setEntries(list);
      listRef.current = list;
      // 列表页默认高亮第一篇；无卡片的详情页不重置（交给 currentArticleSlug 处理）
      if (list.length > 0) setActiveSlug(list[0].slug);

      // 断开旧观察者后重建
      observer?.disconnect();
      if (list.length === 0) return;

      /** 每张卡片进入视口中部时，把时间轴标记到它 */
      observer = new IntersectionObserver(
        (observed) => {
          // 取最靠近视口顶部的可见卡片作为"当前读到"的文章
          const visible = observed
            .filter((e) => e.isIntersecting)
            .sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
          if (visible[0]) {
            const slug = (visible[0].target as HTMLElement).dataset.articleSlug;
            if (slug) setActiveSlug(slug);
          }
        },
        // 视口顶部往下 30% 区域为"正在读"判定区
        { rootMargin: "-10% 0px -60% 0px" }
      );
      cards.forEach((card) => observer!.observe(card));
    };

    // 首帧延迟扫描，等 SSR 内容渲染完成
    const firstScan = setTimeout(scan, 100);

    // 关键：翻页只改 ?page= 查询参数，pathname 不变、组件不卸载，
    // 必须用 MutationObserver 捕获正文卡片被替换的时机，重新扫描 + 重建监听
    const mo = new MutationObserver(() => {
      if (mutationTimer) clearTimeout(mutationTimer);
      mutationTimer = setTimeout(scan, 80);
    });
    mo.observe(document.body, { childList: true, subtree: true });

    return () => {
      clearTimeout(firstScan);
      if (mutationTimer) clearTimeout(mutationTimer);
      mo.disconnect();
      observer?.disconnect();
    };
  }, [pathname]);

  // 同步工作台/编辑器中正在编辑的文章；关闭后取消高亮
  useEffect(() => {
    if (!isDashboard) {
      setDashboardActiveSlug(null);
      return;
    }
    // 新建文章页以 URL 中的 slug 为准，避免事件早于监听注册导致漏掉高亮
    if (isEditor) {
      setDashboardActiveSlug(
        new URLSearchParams(window.location.search).get("slug")
      );
    }
    const handler = (e: Event) => {
      setDashboardActiveSlug(
        (e as CustomEvent<{ slug: string | null }>).detail.slug
      );
    };
    window.addEventListener("moon:editor-active-change", handler);
    return () => window.removeEventListener("moon:editor-active-change", handler);
  }, [isDashboard, isEditor]);

  // activeSlug 变化时，把时间轴容器滚动到对应条目位置（仪表盘不需要）
  useEffect(() => {
    if (isDashboard || !activeSlug || !containerRef.current) return;
    const container = containerRef.current;
    const item = itemRefs.current.get(activeSlug);
    if (!item) return;
    // 只滚动容器内部，不滚动页面。
    // 注意：item.offsetTop 的包含块是所在 li（li 是 relative），不能直接用；
    // 改用两个元素的视口位置差 + 容器已滚动距离，得到准确的容器内偏移
    const targetTop =
      item.getBoundingClientRect().top -
      container.getBoundingClientRect().top +
      container.scrollTop -
      container.clientHeight / 3;
    container.scrollTo({ top: Math.max(0, targetTop), behavior: "smooth" });
  }, [activeSlug, isDashboard]);

  // 页面滚动到底部时兜底：判定区可能覆盖不到最后一篇，直接激活最后一条（仪表盘不需要）
  useEffect(() => {
    if (isDashboard) return;
    const onScroll = () => {
      const atBottom =
        window.innerHeight + window.scrollY >=
        document.documentElement.scrollHeight - 4;
      if (!atBottom) return;
      const last = listRef.current[listRef.current.length - 1];
      if (last) setActiveSlug(last.slug);
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, [isDashboard]);

  // 决定展示哪份数据：仪表盘始终用静态列表（左侧没有文章卡片，不需要滚动跟随）
  const list = isDashboard ? fallback : entries.length > 0 ? entries : fallback;
  const syncing = !isDashboard && entries.length > 0;

  // 当前文章详情页的 slug（路径形如 /articles/xxx）
  const currentArticleSlug = pathname.startsWith("/articles/")
    ? decodeURIComponent(pathname.split("/")[2] ?? "")
    : "";

  // 文章详情页挂载后：把当前文章设为激活态，并滚到时间轴对应位置
  useEffect(() => {
    if (currentArticleSlug) setActiveSlug(currentArticleSlug);
  }, [currentArticleSlug]);

  if (list.length === 0) return null;

  return (
    <div
      ref={containerRef}
      className="relative max-h-[380px] overflow-y-auto scroll-smooth px-1"
    >
      <ul className="space-y-4">
        {list.map((entry, index) => {
          // 列表页跟随滚动、详情页高亮当前文章、博主页高亮正在编辑的文章
          const isActive = isDashboard
            ? dashboardActiveSlug === entry.slug
            : syncing
              ? activeSlug === entry.slug
              : currentArticleSlug === entry.slug;
          return (
            <li key={entry.slug} className="tl-item relative pl-5 group/item">
              {/* 连接下一篇的竖线：从当前圆点下方延伸到下一条目，最后一篇不画 */}
              {index < list.length - 1 && (
                <span className="absolute left-[5px] top-[17px] -bottom-4 w-px bg-[color:var(--color-line)]" />
              )}

              {/* 时间轴圆点：激活时番茄红放大 */}
              <span
                className={cn(
                  "tl-dot absolute left-0 top-1.5 w-[11px] h-[11px] rounded-full transition-all duration-200",
                  isActive
                    ? "tl-dot-on bg-[var(--color-primary)] scale-125"
                    : "bg-[color:var(--color-line)]"
                )}
              />
              <div className="flex items-start gap-1">
                <Link
                  href={`/articles/${entry.slug}`}
                  ref={(el) => {
                    if (el) itemRefs.current.set(entry.slug, el);
                  }}
                  onClick={(e) => {
                    // 新建文章页：切换到该文章的编辑界面
                    if (isEditor) {
                      e.preventDefault();
                      router.push(
                        `/studio/editor?slug=${encodeURIComponent(entry.slug)}`
                      );
                      return;
                    }
                    // 工作台页面：不跳转，派发事件打开编辑窗口
                    if (isDashboard) {
                      e.preventDefault();
                      window.dispatchEvent(
                        new CustomEvent("moon:open-article", { detail: { slug: entry.slug } })
                      );
                    }
                  }}
                  className="tl-link block group flex-1 min-w-0"
                >
                  <div
                    className={cn(
                      "text-[10px] uppercase tracking-wider font-semibold mb-0.5 transition-colors",
                      isActive
                        ? "text-[var(--color-primary)]"
                        : "text-[color:var(--color-ink-soft)]/50"
                    )}
                  >
                    {entry.date}
                  </div>
                  <div
                    className={cn(
                      "text-sm leading-snug transition-colors",
                      isActive
                        ? "font-bold text-[var(--color-ink)]"
                        : "font-medium text-[color:var(--color-ink-soft)] group-hover:text-[var(--color-primary)]"
                    )}
                  >
                    <TranslatedText text={entry.title} />
                  </div>
                </Link>

                {/* 工作台/编辑器：悬停条目时显示删除按钮 */}
                {isDashboard && (
                  <button
                    onClick={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      // 交给仪表盘处理（确认 + 删除 + 刷新）
                      window.dispatchEvent(
                        new CustomEvent("moon:delete-article", {
                          detail: { slug: entry.slug, title: entry.title },
                        })
                      );
                    }}
                    className="shrink-0 mt-0.5 p-1 rounded opacity-0 group-hover/item:opacity-100 focus:opacity-100 text-[color:var(--color-ink-soft)]/50 hover:text-[var(--color-primary)] transition-opacity"
                    title="删除文章"
                    aria-label={`删除文章 ${entry.title}`}
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
