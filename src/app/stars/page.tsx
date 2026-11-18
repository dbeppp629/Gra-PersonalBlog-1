/**
 * 文章星图页面（SSR）
 * 文章数据来自 SQLite，交互由客户端 Canvas 渲染
 */
import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { getMergedArticles } from "@/lib/server/articles-server";
import { ArticleStarMap } from "@/components/stars/article-star-map";

// 文章可能随时新增，星图需要读取最新数据
export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "文章星图",
  description: "以三维星图浏览全部文章，连线表示共享标签。",
};

export default async function StarsPage() {
  const articles = await getMergedArticles();
  const stars = articles.map((article) => ({
    slug: article.slug,
    title: article.title,
    tags: article.tags,
    views: article.views,
    publishedAt: article.publishedAt,
  }));

  return (
    <div>
      <Link
        href="/"
        className="inline-flex items-center gap-1 text-sm text-[color:var(--color-ink-soft)]/60 hover:text-[var(--color-primary)] transition-colors mb-6"
      >
        <ArrowLeft className="w-4 h-4" />
        返回首页
      </Link>

      <header className="mb-8">
        <p className="text-[11px] uppercase tracking-[0.2em] font-bold text-[var(--color-ink-soft)]/60">
          Article Galaxy
        </p>
        <h1 className="mt-2 font-serif font-bold text-3xl lg:text-4xl">
          文章星图
        </h1>
        <p className="mt-3 max-w-2xl text-sm leading-relaxed text-[color:var(--color-ink-soft)]/70">
          每颗星是一篇文章，连线的亮度代表它们共享标签的多少。
          拖动旋转、滚轮缩放，悬停可以看到标题，点击星星即可进入文章。
        </p>
      </header>

      {stars.length === 0 ? (
        <p className="py-16 text-center text-sm text-[color:var(--color-ink-soft)]/60">
          还没有文章，星图暂时是空的。
        </p>
      ) : (
        <ArticleStarMap articles={stars} />
      )}
    </div>
  );
}
