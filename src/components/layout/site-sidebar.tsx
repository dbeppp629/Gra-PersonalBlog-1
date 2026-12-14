/**
 * 站点侧边栏 —— 杂志风
 *
 * 无卡片，只用细标题 + 简洁分隔
 * 三个区块：搜索、标签、最新文章（时间轴）、博主介绍
 */
import { useId } from "react";
import { T } from "@/lib/i18n";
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
  const orbitMaskId = useId();
  // 静态回退数据：文章详情页等没有卡片列表的页面使用（全量，保证任意文章都能在时间轴定位）
  const latest = articles.map((a) => ({
    slug: a.slug,
    title: a.title,
    date: a.date,
  }));

  return (
    <div className={showHomeIntro ? "space-y-8" : "lg:sticky lg:top-10 space-y-8"}>
      {showHomeIntro && (
        <section className="home-profile">
          <AssistantLauncher>
          <div className="home-profile-art" aria-hidden="true">
            <svg viewBox="0 0 240 240" fill="none">
              <defs>
                <clipPath id={`${orbitMaskId}-back`}>
                  <rect x="-16" y="-16" width="272" height="136" />
                </clipPath>
                <mask id={orbitMaskId} maskUnits="userSpaceOnUse" x="-16" y="-16" width="272" height="272">
                  <rect x="-16" y="-16" width="272" height="272" fill="white" />
                  <g clipPath={`url(#${orbitMaskId}-back)`}>
                    <circle cx="120" cy="120" r="66" fill="black" />
                  </g>
                </mask>
              </defs>
              <circle cx="120" cy="120" r="101" stroke="currentColor" strokeWidth="1" strokeDasharray="3 7" opacity=".42" />
              <ellipse cx="120" cy="120" rx="109" ry="30" stroke="currentColor" strokeWidth="2.2" transform="rotate(-25 120 120)" opacity=".9" />
              <circle cx="120" cy="120" r="66" fill="currentColor" opacity=".14" />
              <path d="M144 59a66 66 0 1 0 38 102 58 58 0 0 1-38-102Z" transform="translate(-8.013 -3.034)" fill="#d7dee2" />
              <g className="home-sky-stars" stroke="#ffe59a" strokeWidth="2" strokeLinecap="round">
                <path d="M52 59v16m-8-8h16" />
                <path d="M184 156v18m-9-9h18" />
                <path d="M179 54v10m-5-5h10" />
                <circle cx="49" cy="166" r="3" fill="#ffe59a" stroke="none" />
                <circle cx="200" cy="93" r="2" fill="#ffe59a" stroke="none" />
              </g>
              <g transform="rotate(-25 120 120)" fill="#ffe59a" mask={`url(#${orbitMaskId})`}>
                <path className="home-orbit-moving" d="M0 -8 2 -2 8 0 2 2 0 8 -2 2 -8 0 -2 -2Z">
                  <animateMotion dur="22s" repeatCount="indefinite" path="M229 120 A109 30 0 1 1 11 120 A109 30 0 1 1 229 120" />
                </path>
                <path className="home-orbit-moving" d="M0 -6 1.5 -1.5 6 0 1.5 1.5 0 6 -1.5 1.5 -6 0 -1.5 -1.5Z">
                  <animateMotion dur="28s" repeatCount="indefinite" path="M11 120 A109 30 0 1 1 229 120 A109 30 0 1 1 11 120" />
                </path>
                <path className="home-orbit-still" transform="translate(229 120)" d="M0 -8 2 -2 8 0 2 2 0 8 -2 2 -8 0 -2 -2Z" />
                <path className="home-orbit-still" transform="translate(11 120)" d="M0 -6 1.5 -1.5 6 0 1.5 1.5 0 6 -1.5 1.5 -6 0 -1.5 -1.5Z" />
              </g>
            </svg>
          </div>
          </AssistantLauncher>
        </section>
      )}
      {/* 搜索框：内联实时搜索，不跳转页面 */}
      <section>
        <SidebarTitle><T k="search" /></SidebarTitle>
        <SidebarSearch articles={articles} />
      </section>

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
          <p className="text-sm leading-relaxed text-[color:var(--color-ink-soft)]">
            <T k="aboutText" />
          </p>
        </section>
      )}
    </div>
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
