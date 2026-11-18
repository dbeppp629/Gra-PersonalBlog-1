/**
 * 站点侧边栏 —— 杂志风
 *
 * 无卡片，只用细标题 + 简洁分隔
 * 三个区块：搜索、标签、最新文章（时间轴）、博主介绍
 */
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
}: {
  articles: SidebarArticle[];
  tags: string[];
  /** 是否展示“关于”区块（编辑页隐藏） */
  showAbout?: boolean;
}) {
  // 静态回退数据：文章详情页等没有卡片列表的页面使用（全量，保证任意文章都能在时间轴定位）
  const latest = articles.map((a) => ({
    slug: a.slug,
    title: a.title,
    date: a.date,
  }));

  return (
    <div className="lg:sticky lg:top-10 space-y-8">
      {/* 搜索框：内联实时搜索，不跳转页面 */}
      <section>
        <SidebarTitle>搜索</SidebarTitle>
        <SidebarSearch articles={articles} />
      </section>

      {/* 标签云 —— 点击内联筛选，不跳转页面 */}
      <section>
        <SidebarTitle>标签</SidebarTitle>
        <SidebarTags tags={tags} articles={articles} />
      </section>

      {/* 最新文章 —— 与页面滚动同步的时间轴 */}
      <section>
        <SidebarTitle>时间轴</SidebarTitle>
        <ScrollTimeline fallback={latest} />
      </section>

      {/* 博主简介 —— 最后一个块用番茄红细边框；编辑页不展示 */}
      {showAbout && (
        <section className="pt-4 border-t-2 border-[var(--color-primary)]">
          <SidebarTitle>关于</SidebarTitle>
          <p className="text-sm leading-relaxed text-[color:var(--color-ink-soft)]">
            热爱技术与生活的全栈开发者，喜欢把学到的东西整理成文字，分享给需要的人。
          </p>
        </section>
      )}
    </div>
  );
}

/**
 * 侧边栏标题：装饰性大写 + 小方块
 */
function SidebarTitle({ children }: { children: React.ReactNode }) {
  return (
    <h3 className="flex items-center gap-2 text-[11px] uppercase tracking-[0.2em] font-bold text-[var(--color-ink)] mb-3">
      <span className="w-2 h-2 bg-[var(--color-accent)]" />
      {children}
    </h3>
  );
}
