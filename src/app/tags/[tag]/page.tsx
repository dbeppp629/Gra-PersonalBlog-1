/**
 * 标签分类页面（SSR）
 * - 根据 URL 参数 tag 获取对应文章列表
 * - 支持分页
 */
import type { Metadata } from "next";
import Link from "next/link";
import { Tag as TagIcon, ArrowLeft } from "lucide-react";
import { getMergedArticles } from "@/lib/server/articles-server";
import { ArticleList } from "@/components/articles/article-list";

// 标签结果需包含运行时新建的文章
export const dynamic = "force-dynamic";

/**
 * 标签页面元数据
 * Next.js 16 中 params 是 Promise，需要 await
 */
export async function generateMetadata({
  params,
}: {
  params: Promise<{ tag: string }>;
}): Promise<Metadata> {
  const { tag } = await params;
  const tagName = decodeURIComponent(tag);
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
  params,
}: {
  params: Promise<{ tag: string }>;
}) {
  const { tag } = await params;
  const tagName = decodeURIComponent(tag);

  // 获取该标签下的所有文章（含用户新建）
  const articles = (await getMergedArticles()).filter((a) => a.tags.includes(tagName));

  // 如果没有任何文章带该标签，显示 404
  if (articles.length === 0) {
    return (
      <div className="text-center py-16">
        <h1 className="text-2xl font-serif font-bold mb-4">标签 "{tagName}" 暂无文章</h1>
        <Link
          href="/"
          className="inline-flex items-center gap-1 text-primary hover:underline"
        >
          <ArrowLeft className="w-4 h-4" />
          返回首页
        </Link>
      </div>
    );
  }

  return (
    <div>
      {/* 返回链接 */}
      <Link
        href="/"
        className="inline-flex items-center gap-1 text-sm text-[color:var(--color-ink-soft)]/60 hover:text-[var(--color-primary)] transition-colors mb-6"
      >
        <ArrowLeft className="w-4 h-4" />
        返回文章列表
      </Link>

      {/* 标签头部：统一卡片样式 + 左侧强调色条 */}
      <header className="ui-card relative mb-8 p-6 pl-8 overflow-hidden">
        <span className="absolute left-0 top-0 bottom-0 w-1.5 bg-[var(--color-primary)]" />
        <div className="flex items-center gap-3">
          <div className="w-12 h-12 rounded-full bg-[var(--color-primary)] text-[var(--color-primary-contrast)] flex items-center justify-center">
            <TagIcon className="w-6 h-6" />
          </div>
          <div>
            <h1 className="text-2xl font-serif font-bold">#{tagName}</h1>
            <p className="text-sm text-[color:var(--color-ink-soft)]/60">
              共 {articles.length} 篇相关文章
            </p>
          </div>
        </div>
      </header>

      {/* 文章列表 */}
      <ArticleList articles={articles} />
    </div>
  );
}
