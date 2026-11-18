/**
 * 文章详情页（SSR + Streaming）
 * - 服务端获取文章数据和评论
 * - 富文本内容渲染
 * - 侧边栏：目录导航 + 阅读进度时间轴标注
 * - 评论和评分组件
 * - 支持根据文章内容自动生成目录
 */
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { cookies } from "next/headers";
import { getMergedArticles, getMergedArticleBySlug, recordArticleView, getCommentsForArticle } from "@/lib/server/articles-server";
import { readVisitorEmail, readVisitorNickname } from "@/lib/server/store";
import { isStudioAuthenticated } from "@/lib/server/auth";
import { formatDate } from "@/lib/utils";
import { CommentSection } from "@/components/comments/comment-section";
import { ArticleBody } from "@/components/articles/article-body";
import { EmojiRate } from "@/components/rating/emoji-rate";
import { MediaEnhancer } from "@/components/articles/media-enhancer";

// 文章支持运行时新建/编辑，改为动态渲染保证数据实时（fs JSON 存储）
export const dynamic = "force-dynamic";

/**
 * 生成静态参数（SSG）- 预渲染所有文章详情页
 * 运行时新建的文章不在此列，靠 dynamicParams（默认开启）按需生成
 */
export async function generateStaticParams() {
  const articles = await getMergedArticles();
  return articles.map((article) => ({
    slug: article.slug,
  }));
}

/**
 * 动态元数据（每篇文章的 SEO）
 * Next.js 16 中 params 是 Promise，需要 await
 */
export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const article = await getMergedArticleBySlug(slug);
  if (!article) return { title: "文章未找到" };

  return {
    title: article.title,
    description: article.excerpt,
    keywords: article.tags,
    openGraph: {
      type: "article",
      title: article.title,
      description: article.excerpt,
      publishedTime: article.publishedAt,
      authors: [article.author.name],
      tags: article.tags,
    },
  };
}


/**
 * 文章详情页
 * Next.js 16 中 params 是 Promise，需要 await
 */
export default async function ArticleDetailPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  // 访问即计数：浏览量 +1 并持久化（同时返回最新统计）
  const article = await recordArticleView(slug);

  // 文章不存在时返回 404
  if (!article) {
    notFound();
  }

  // 评论：内置示例评论 + 访客提交（真实持久化）
  const comments = await getCommentsForArticle(slug);

  // 匿名访客：读取 Cookie 对应的访客昵称与邮箱，自动回填评论表单
  const visitorId = (await cookies()).get("moon_visitor")?.value;
  const visitorNickname = visitorId
    ? await readVisitorNickname(visitorId)
    : "";
  const visitorEmail = visitorId ? await readVisitorEmail(visitorId) : "";

  // 博主本人登录后浏览：评论以“博主”身份发表并展示作者标识
  const isBlogger = await isStudioAuthenticated();
  const formNickname = isBlogger ? "博主" : visitorNickname;

  return (
    <article>
      {/* 返回链接 */}
      <Link
        href="/"
        className="inline-flex items-center gap-1 text-sm text-[color:var(--color-ink-soft)]/60 hover:text-[var(--color-primary)] transition-colors mb-8 font-serif italic"
      >
        ← 返回文章列表
      </Link>

      {/* 文章头部 —— 杂志编辑风 */}
      <header className="mb-10 pb-8 border-b-2 border-[var(--color-ink)]">
        {/* Marker 标题（柠檬黄荧光笔效果） */}
        <h1 className="font-serif font-black text-[2.4rem] md:text-[3.4rem] leading-[1.1] mb-5">
          <span className="marker-title">{article.title}</span>
        </h1>

        {/* 标签（纯展示，不跳转） */}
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

        {/* 摘要 —— 斜体衬线 */}
        <p className="font-serif italic text-xl leading-relaxed text-[color:var(--color-ink-soft)] max-w-[640px]">
          {article.excerpt}
        </p>
      </header>

      {/* 文章正文：支持选中文字发表段落评价 */}
      <ArticleBody
        html={article.content}
        articleSlug={article.slug}
        initialNickname={formNickname}
        initialEmail={isBlogger ? "" : visitorEmail}
        isBlogger={isBlogger}
      />

      {/* 媒体增强：为带章节的视频注入可点击的章节条 */}
      <MediaEnhancer />

      {/* 表情态度组件：直接排在文章末尾，细线与评论区分隔 */}
      <div className="mt-12 py-8 border-y border-[color:var(--color-line)]">
        <EmojiRate articleSlug={article.slug} />
      </div>

      {/* 评论区 */}
      <CommentSection
        articleSlug={article.slug}
        initialComments={comments}
        initialNickname={formNickname}
        initialEmail={isBlogger ? "" : visitorEmail}
        isBlogger={isBlogger}
      />
    </article>
  );
}
