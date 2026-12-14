/** 博客首页 */
import type { Metadata } from "next";
import Link from "next/link";
import { getMergedArticles } from "@/lib/server/articles-server";
import { ArticleList } from "@/components/articles/article-list";
import { Pagination } from "@/components/articles/pagination";
import { T } from "@/lib/i18n";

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
      {/* 刊头：巨型字标 + 篇数贴纸；筛选时改为大标题 */}
      {tag || query ? (
        <>
          <h1 className="mag-heading"><T k="filterResults" /></h1>
          <div className="home-filter mb-10 flex flex-wrap items-center gap-x-6 gap-y-2 text-lg font-bold">
            {tag && <span><T k="tag" /> <span className="marker-title">#{tag}</span></span>}
            {query && <span><T k="searching" /> <span className="marker-title">{query}</span></span>}
            <span>{total} <T k="articlesCount" /></span>
            <Link href="/" className="text-[var(--color-primary)] underline underline-offset-4"><T k="clear" /></Link>
          </div>
        </>
      ) : (
        <header className="masthead">
          <h1 className="masthead-title" aria-label="MOON">
            <span aria-hidden="true">M</span>
            <span className="masthead-disc" aria-hidden="true" />
            <span aria-hidden="true">ON</span>
          </h1>
          <div className="masthead-sticker" aria-hidden="true">
            <div><strong>{total}</strong><span><T k="articlesCount" /></span></div>
          </div>
        </header>
      )}

      {/* 文章列表 */}
      <div className="home-article-list">
        <ArticleList articles={pagedArticles} startIndex={startIndex} />
      </div>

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
