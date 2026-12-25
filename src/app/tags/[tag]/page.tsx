/**
 * 标签分类页面（SSR）
 * - 根据 URL 参数 tag 获取对应文章列表
 * - 支持分页
 */
import type { Metadata } from "next";
import { cache } from "react";
import Link from "next/link";
import { getMergedArticles } from "@/lib/server/articles-server";
import { PAGE_SIZE } from "@/lib/article-list";
import { Pagination } from "@/components/articles/pagination";
import { ArticleList } from "@/components/articles/article-list";

// 标签结果需包含运行时新建的文章
export const dynamic = "force-dynamic";

// 优先匹配原名，避免把名称中真实存在的 %20 等字符再次解码。
const loadCategory = cache(async (value: string) => {
  const all = await getMergedArticles();
  let tagName = value;
  if (value.includes("%") && !all.some(a => a.tags.includes(value))) {
    try {
      const decoded = decodeURIComponent(value);
      if (all.some(a => a.tags.includes(decoded))) tagName = decoded;
    } catch { /* 标签可以包含单独的百分号 */ }
  }
  return { tagName, articles: all.filter(a => a.tags.includes(tagName)) };
});

/**
 * 标签页面元数据
 * Next.js 16 中 params 是 Promise，需要 await
 */
export async function generateMetadata({
  params,
}: {
  params: Promise<{ tag: string }>;
}): Promise<Metadata> {
  const { tagName } = await loadCategory((await params).tag);
  return {
    title: `标签：${tagName}`,
    description: `所有带 "${tagName}" 标签的文章`,
  };
}

/**
 * 标签分类页面
 * Next.js 16 中 params 是 Promise，需要 await
 */
export default async function TagPage({
  params, searchParams,
}: {
  searchParams: Promise<{ page?: string | string[] }>;
  params: Promise<{ tag: string }>;
}) {
  const { tagName, articles } = await loadCategory((await params).tag);

  const { page } = await searchParams;
  const totalPages = Math.max(1, Math.ceil(articles.length / PAGE_SIZE));
  const currentPage = Math.min(totalPages, Math.max(1, typeof page === "string" ? parseInt(page, 10) || 1 : 1));
  const startIndex = (currentPage - 1) * PAGE_SIZE;

  return (
    <div>
      <Link href="/" className="folio-back">返回文章列表</Link>
      <header className="index-heading">
        <h1 className="mag-heading"><span className="marker-title">#{tagName}</span></h1>
        <span>{articles.length} 篇文章</span>
      </header>
      <ArticleList articles={articles.slice(startIndex, startIndex + PAGE_SIZE)} startIndex={startIndex} tag={tagName} category />
      <Pagination currentPage={currentPage} totalPages={totalPages} basePath={"/tags/" + encodeURIComponent(tagName)} />
    </div>
  );
}
