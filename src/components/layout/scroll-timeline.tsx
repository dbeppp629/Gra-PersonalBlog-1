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
import { usePathname } from "next/navigation";
import Link from "next/link";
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
  /** 从页面 DOM 扫描出的条目；为空表示当前页面没有文章列表 */
  const [entries, setEntries] = useState<TimelineEntry[]>([]);
  /** 当前滚动到的文章 slug */
  const [activeSlug, setActiveSlug] = useState<string>("");
  const containerRef = useRef<HTMLDivElement>(null);
  const itemRefs = useRef<Map<string, HTMLAnchorElement>>(new Map());
  /** 最近一次扫描到的条目（供滚动到底部的兜底逻辑使用） */
  const listRef = useRef<TimelineEntry[]>([]);
  const isList = pathname === "/" || pathname.startsWith("/tags/");
  const currentArticleSlug = pathname.startsWith("/articles/")
    ? decodeURIComponent(pathname.split("/")[2] ?? "")
    : "";
  const scrollTarget = currentArticleSlug || (isList ? activeSlug : "");

  // 路由变化时重新扫描页面文章卡片
  useEffect(() => {
    if (!isList) return;
    const main = document.querySelector("main");
    if (!main) return;
    let previous: HTMLElement[] | undefined;
    let observer: IntersectionObserver | null = null;
    /** DOM 变化后的防抖定时器 */
    let mutationTimer: ReturnType<typeof setTimeout> | null = null;

    /** 扫描 DOM，构建时间轴条目并重建可见性监听 */
    const scan = () => {
      const cards = Array.from(main.querySelectorAll<HTMLElement>("[data-article-slug]"));
      if (previous?.length === cards.length && cards.every((card, i) => card === previous?.[i])) return;
      previous = cards;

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
    mo.observe(main, { childList: true, subtree: true });

    return () => {
      clearTimeout(firstScan);
      if (mutationTimer) clearTimeout(mutationTimer);
      mo.disconnect();
      observer?.disconnect();
    };
  }, [pathname, isList]);

  // activeSlug 变化时，把时间轴容器滚动到对应条目位置
  useEffect(() => {
    if (!scrollTarget || !containerRef.current) return;
    const container = containerRef.current;
    const item = itemRefs.current.get(scrollTarget);
    if (!item) return;
    // 只滚动容器内部，不滚动页面。
    // 注意：item.offsetTop 的包含块是所在 li（li 是 relative），不能直接用；
    // 改用两个元素的视口位置差 + 容器已滚动距离，得到准确的容器内偏移
    const targetTop =
      item.getBoundingClientRect().top -
      container.getBoundingClientRect().top +
      container.scrollTop -
      container.clientHeight / 3;
    container.scrollTo({ top: Math.max(0, targetTop), behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth" });
  }, [scrollTarget, entries]);

  // 页面滚动到底部时兜底：判定区可能覆盖不到最后一篇，直接激活最后一条
  useEffect(() => {
    if (!isList) return;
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
  }, [isList]);

  // 决定展示哪份数据：详情页使用静态文章列表
  const syncing = isList && entries.length > 0;
  const list = syncing ? entries : fallback;
  useEffect(() => {
    const rail = containerRef.current;
    if (!rail) return;
    const track = rail.querySelector("ul")!;
    let frame = 0;
    let y: number | null = null;
    let hovered: Element | null = null;
    function draw() {
      frame = 0;
      if (y === null) return;
      const top = track.getBoundingClientRect().top;
      const title = track.querySelector("li:hover .tl-title");
      const box = title !== hovered ? title?.getBoundingClientRect() : null;
      if (box) {
        track.style.setProperty("--line-top", (box.top - top - 3) + "px");
        track.style.setProperty("--line-height", (box.height + 6) + "px");
      }
      hovered = title;
      track.style.setProperty("--locator", (y - top) + "px");
    }
    function schedule() { if (!frame) frame = requestAnimationFrame(draw); }
    function move(event: PointerEvent) {
      if (event.pointerType === "touch") return;
      y = event.clientY;
      schedule();
    }
    function leave() {
      y = null;
      hovered = null;
    }
    rail.addEventListener("pointerleave", leave);
    rail.addEventListener("pointermove", move);
    rail.addEventListener("scroll", schedule);
    return () => {
      cancelAnimationFrame(frame);
      rail.removeEventListener("pointerleave", leave);
      rail.removeEventListener("pointermove", move);
      rail.removeEventListener("scroll", schedule);
    };
  }, [list]);
  if (list.length === 0) return null;

  return (
    <>
      <div ref={containerRef} className="tl-index" data-flow>
        <ul>
          {list.map((entry, index) => {
            const isActive = syncing
                ? activeSlug === entry.slug
                : currentArticleSlug === entry.slug;
            const startsDay = entry.date !== list[index - 1]?.date;
            const date = startsDay && entry.date.match(/^(\d{4})年(\d{1,2})月(\d{1,2})日$/);
            return (
              <li key={entry.slug} data-current={isActive || undefined}>
                {startsDay && (
                  <div className="tl-day" aria-hidden="true">
                    {date ? `${date[1]}.${date[2].padStart(2, "0")}.${date[3].padStart(2, "0")}` : entry.date}
                  </div>
                )}
                <div className="tl-row group/item" data-active={isActive || undefined}>
                  <Link
                    href={`/articles/${entry.slug}`}
                    ref={(el) => {
                      if (el) itemRefs.current.set(entry.slug, el);
                      else itemRefs.current.delete(entry.slug);
                    }}
                    aria-current={isActive ? "location" : undefined}
                    className="tl-link"
                  >
                    <span className="tl-node" aria-hidden="true" />
                    <span className="sr-only">{entry.date} </span>
                    <span className="tl-title"><TranslatedText text={entry.title} /></span>
                  </Link>
                </div>
              </li>
            );
          })}
        </ul>
      </div>
    </>
  );
}
