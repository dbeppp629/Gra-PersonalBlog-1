/**
 * 文章效果预览页（博主工作台）
 *
 * 只渲染文章本身的排版效果：
 * - 不包含博客端的“返回文章列表”等导航
 * - 不包含评分与评论区
 * - 不累计真实浏览量（作者预览不计入统计）
 */
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { StudioAuthGuard } from "@/components/studio/studio-auth-guard";
import { getMergedArticleBySlug } from "@/lib/server/articles-server";
import { MediaEnhancer } from "@/components/articles/media-enhancer";

// 文章可能在编辑器里刚保存，预览时始终读取最新数据
export const dynamic = "force-dynamic";

export default async function StudioPreviewPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const article = await getMergedArticleBySlug(slug, true);
  if (!article) notFound();

  return (
    <StudioAuthGuard>
      <article>
      {/* 顶部操作栏：只返回工作台，不进入博客文章列表 */}
      <div className="flex items-center justify-between gap-4 mb-8 pb-4 border-b border-[color:var(--color-line)]">
        <Link
          href="/studio"
          className="inline-flex items-center gap-1 text-sm text-[color:var(--color-ink-soft)]/60 hover:text-[var(--color-primary)] transition-colors"
        >
          <ArrowLeft className="w-4 h-4" />
          返回工作台
        </Link>
        <span className="text-xs uppercase tracking-[0.2em] font-bold text-[color:var(--color-ink-soft)]/50">
          效果预览
        </span>
      </div>

      {/* 文章头部 —— 与详情页一致的排版 */}
      <header className="mb-10 pb-8 border-b-2 border-[var(--color-ink)]">
        <h1 className="font-serif font-black text-[2.4rem] md:text-[3.4rem] leading-[1.1] mb-5">
          <span className="marker-title">{article.title}</span>
        </h1>

        <div className="flex flex-wrap gap-2 mb-5">
          {article.tags.map((tag) => (
            <span
              key={tag}
              className="text-[11px] uppercase tracking-wider font-bold border border-[color:var(--color-line)] px-2 py-1"
            >
              #{tag}
            </span>
          ))}
        </div>

        <p className="font-serif italic text-xl leading-relaxed text-[color:var(--color-ink-soft)] max-w-[640px]">
          {article.excerpt}
        </p>
      </header>

      {/* 文章正文 */}
      <div
        className="article-content mt-8"
        dangerouslySetInnerHTML={{ __html: article.content }}
      />

      {/* 媒体增强：为带章节的视频注入可点击的章节条 */}
      <MediaEnhancer />
      </article>
    </StudioAuthGuard>
  );
}
