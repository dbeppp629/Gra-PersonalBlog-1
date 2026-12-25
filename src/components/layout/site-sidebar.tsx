/**
 * 站点侧边栏 —— 杂志风
 *
 * 无卡片，只用细标题 + 简洁分隔
 * 前台展示标签、时间轴和简介，编辑器保留文章搜索
 */
import { useEffect, useRef } from "react";
import { usePathname } from "next/navigation";
import { SidebarAbout, T } from "@/lib/i18n";
import { AssistantLauncher } from "./assistant-launcher";
import { ScrollTimeline } from "./scroll-timeline";
import { SidebarSearch } from "./sidebar-search";
import { SidebarTags } from "./sidebar-tags";

/** 侧边栏需要的最小文章结构（由服务端 layout 注入，可安全序列化） */
export interface SidebarArticle {
  slug: string;
  title: string;
  excerpt: string;
  tags: string[];
  date: string;
}

export function SiteSidebar({
  articles,
  tags,
  showAbout = true,
  showHomeIntro = false,
}: {
  articles: SidebarArticle[];
  tags: string[];
  /** 是否展示“关于”区块（编辑页隐藏） */
  showAbout?: boolean;
  showHomeIntro?: boolean;
}) {
  const articlePage = usePathname() !== "/about";
  const tools = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const panel = tools.current;
    if (!panel || !panel.closest("main aside")) return;
    const observer = new ResizeObserver(() => {
      const timeline = panel.querySelector<HTMLElement>(".tl-index");
      panel.style.setProperty("--sidebar-height", panel.offsetHeight + "px");
      panel.style.setProperty("--sidebar-rest", (panel.offsetHeight - (timeline?.offsetHeight ?? 0)) + "px");
    });
    observer.observe(panel);
    return () => observer.disconnect();
  }, []);
  // 静态回退数据：文章详情页等没有卡片列表的页面使用（全量，保证任意文章都能在时间轴定位）
  const latest = articles.map((a) => ({
    slug: a.slug,
    title: a.title,
    date: a.date,
  }));

  return (
    <>
      {showHomeIntro && (
        <section className="home-profile mb-8">
          <AssistantLauncher placement="profile" />
        </section>
      )}
      <div ref={tools} className="space-y-8 lg:sticky lg:top-20 article-tools">
      {articlePage && (
        <section>
          <SidebarTitle><T k="search" /></SidebarTitle>
          <SidebarSearch />
        </section>
      )}

      {/* 标签云 —— 点击内联筛选，不跳转页面 */}
      <section>
        <SidebarTitle><T k="tags" /></SidebarTitle>
        <SidebarTags tags={tags} articles={articles} />
      </section>

      {/* 最新文章 —— 与页面滚动同步的时间轴 */}
      <section>
        <SidebarTitle><T k="timeline" /></SidebarTitle>
        <ScrollTimeline fallback={latest} />
      </section>

      {/* 博主简介 —— 最后一个块用番茄红细边框；编辑页不展示 */}
      {showAbout && (
        <section>
          <SidebarTitle><T k="about" /></SidebarTitle>
          <p className="whitespace-pre-line [overflow-wrap:anywhere] text-sm leading-relaxed text-[color:var(--color-ink-soft)]">
            <SidebarAbout />
          </p>
        </section>
      )}
      </div>
    </>
  );
}

/**
 * 侧边栏标题
 */
function SidebarTitle({ children }: { children: React.ReactNode }) {
  return (
    <h3 className="mb-3 font-display text-2xl font-black leading-none tracking-tight">
      <span className="marker-title">{children}</span>
    </h3>
  );
}
