/**
 * 博客首页 —— 杂志编辑风
 *
 * 参考 The Marginalian：
 * - Hero 区域大衬线字 + 柠檬黄 marker 标题
 * - 文章列表：排版驱动，细线分隔，无卡片
 * - 分页用番茄红圆点
 */
import type { Metadata } from "next";
import Link from "next/link";
import { getMergedArticles } from "@/lib/server/articles-server";
import { ArticleList } from "@/components/articles/article-list";
import { Pagination } from "@/components/articles/pagination";

export const metadata: Metadata = {
  title: "Home",
  description: "Moon 的个人博客首页",
};

/** 首页每页文章数 */
const PAGE_SIZE = 15;

export default async function HomePage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const resolved = await searchParams;
  const get = (k: string) => {
    const v = resolved[k];
    return Array.isArray(v) ? v[0] : v;
  };

  const requestedPage = parseInt(get("page") || "1", 10);
  const page = Number.isNaN(requestedPage) ? 1 : Math.max(1, requestedPage);
  const tag = get("tag");
  const query = get("q")?.trim().toLowerCase();

  let allArticles = await getMergedArticles();
  if (tag) allArticles = allArticles.filter((a) => a.tags.includes(tag));
  if (query)
    allArticles = allArticles.filter(
      (a) =>
        a.title.toLowerCase().includes(query) ||
        a.excerpt.toLowerCase().includes(query) ||
        a.tags.some((t) => t.toLowerCase().includes(query))
    );

  const total = allArticles.length;
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const currentPage = Math.min(page, totalPages);
  const startIndex = (currentPage - 1) * PAGE_SIZE;
  const pagedArticles = allArticles.slice(startIndex, startIndex + PAGE_SIZE);

  const paginationQuery = { tag, q: query };

  return (
    <div>
      {/* Hero：大衬线标题（marker 标题已按需求移除） */}
      {!tag && !query && currentPage === 1 && (
        <section className="mb-12 pb-8 border-b-2 border-[var(--color-ink)]">
          <p className="font-serif italic text-lg text-[color:var(--color-ink-soft)] max-w-[620px]">
            这里是 Moon 的个人博客——技术学习笔记、项目实践记录，以及偶尔写写的人生随笔。
            欢迎探索，欢迎留言。
          </p>

          {/* 星图探索入口 */}
          <Link
            href="/stars"
            className="mt-6 inline-flex items-center gap-3 rounded-md border border-[color:var(--color-line)] bg-[color:var(--color-paper)] px-5 py-3 transition-colors hover:border-[var(--color-primary)] hover:bg-[var(--color-accent)]/30"
          >
            <span className="relative inline-flex h-8 w-8 items-center justify-center rounded-full bg-[var(--color-onyx)] text-[var(--color-accent)]">
              <svg
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                className="h-4 w-4"
              >
                <circle cx="12" cy="12" r="9" />
                <path d="M3 12h18" />
                <path d="M12 3a14 14 0 0 1 0 18" />
                <path d="M12 3a14 14 0 0 0 0 18" />
              </svg>
            </span>
            <div className="leading-tight">
              <p className="font-serif text-sm font-bold text-[var(--color-ink)] group-hover:text-[var(--color-primary)]">
                用星图探索博客
              </p>
              <p className="text-[11px] text-[color:var(--color-ink-soft)]/60">
                三维球面 · 标签连线 · 点击进入
              </p>
            </div>
          </Link>
        </section>
      )}

      {/* 筛选提示 */}
      {(tag || query) && (
        <div className="mb-8 pb-4 border-b border-[color:var(--color-line)] flex items-center justify-between text-sm">
          <div className="text-[color:var(--color-ink-soft)]">
            {tag && <span>标签 <strong className="text-[var(--color-primary)]">#{tag}</strong></span>}
            {tag && query && <span> · </span>}
            {query && <span>搜索 <strong className="text-[var(--color-primary)]">"{query}"</strong></span>}
            <span className="text-[color:var(--color-ink-soft)]/60 ml-2">（{total} 篇）</span>
          </div>
          <Link href="/" className="underline underline-offset-4 hover:text-[var(--color-primary)]">清除</Link>
        </div>
      )}

      {/* 文章列表 */}
      <ArticleList articles={pagedArticles} />

      {/* 分页 */}
      <Pagination
        currentPage={currentPage}
        totalPages={totalPages}
        basePath="/"
        query={paginationQuery}
      />
    </div>
  );
}
