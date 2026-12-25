/**
 * 文章效果预览页（博主工作台）
 *
 * 只渲染文章本身的排版效果：
 * - 不包含博客端的“返回文章列表”等导航
 * - 不包含评分与评论区
 * - 不累计真实浏览量（作者预览不计入统计）
 */
import { StudioBackIcon } from "@/components/studio/studio-heading";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requireStudio } from "@/components/studio/studio-auth-guard";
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
  await requireStudio(`/studio/preview/${encodeURIComponent(slug)}`);
  const article = await getMergedArticleBySlug(slug, true);
  if (!article) notFound();

  return (
    <article className="reading-sheet mx-auto w-full max-w-[720px]">
    {/* 顶部操作栏：只返回工作台，不进入博客文章列表 */}
    <div className="flex items-center justify-between gap-4 mb-8 pb-4 border-b-[3px] border-ink">
      <Link
        href="/studio"
        className="folio-back"
      >
        <StudioBackIcon />返回工作台
      </Link>
      <span className="bg-ink px-3 py-1 text-sm font-bold text-paper">
        效果预览
      </span>
    </div>

    {/* 文章头部 —— 与详情页一致的排版 */}
    <header className="reading-head">
      <h1 className="reading-title">
        <span className="marker-title">{article.title}</span>
      </h1>

      {article.tags.length > 0 && (
        <div className="reading-byline">
          {article.tags.map(tag => (
            <span key={tag} className="article-tag">{tag}</span>
          ))}
        </div>
      )}

      {article.excerpt && <p className="reading-excerpt">{article.excerpt}</p>}
    </header>

    {/* 文章正文 */}
    <div
      className="article-content mt-8"
      dangerouslySetInnerHTML={{ __html: article.content }}
    />

    {/* 媒体增强：为带章节的视频注入可点击的章节条 */}
    <MediaEnhancer />
    </article>
  );
}
