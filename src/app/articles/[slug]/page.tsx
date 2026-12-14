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
import { T, TranslatedText } from "@/lib/i18n";
import { CommentSection } from "@/components/comments/comment-section";
import { ArticleBody } from "@/components/articles/article-body";
import { EmojiRate } from "@/components/rating/emoji-rate";
import { MediaEnhancer } from "@/components/articles/media-enhancer";
import { formatDate } from "@/lib/utils";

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

  const all = await getMergedArticles();
  const idx = all.findIndex((a) => a.slug === slug);
  const nextArticle = all.length > 1 ? all[(idx + 1) % all.length] : null;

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
    <article id="article-content">
      {/* 返回链接 */}
      <Link
        href="/"
        className="inline-flex items-center gap-1 text-lg font-black hover:text-[var(--color-primary)] transition-colors mb-8"
      >
        ← <T k="back" />
      </Link>

      {/* 文章头部 —— 巨型标题 */}
      <header className="mb-12">
        <h1 className="mb-8 font-display text-[clamp(2.8rem,8vw,6.5rem)] font-black leading-[1.3] tracking-[-0.035em] [text-wrap:balance] [overflow-wrap:anywhere]">
          <span className="marker-title"><TranslatedText text={article.title} /></span>
        </h1>

        {/* 摘要 */}
        <p className="font-serif text-xl md:text-2xl leading-relaxed text-[color:var(--color-ink-soft)] max-w-[40rem]">
          <TranslatedText text={article.excerpt} />
        </p>

        {/* 元信息：日期 · 阅读时长 · 浏览量 */}
        <div className="mt-6 flex flex-wrap items-center gap-x-5 gap-y-2 text-sm font-black">
          <span className="bg-[var(--color-onyx)] px-3 py-1 text-[#f3efe5]">{formatDate(article.publishedAt)}</span>
          <span>{article.readingTime} min read</span>
          <span>{article.views.toLocaleString()} views</span>
        </div>

        {/* 标签（纯展示，不跳转） */}
        <div className="mt-4 flex flex-wrap gap-x-4 gap-y-1 text-sm font-bold text-[var(--color-primary)]">
          {article.tags.map((tag) => (
            <span key={tag}>#{tag}</span>
          ))}
        </div>
      </header>

      {article.coverImage && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={article.coverImage} alt="" className="mb-12 max-h-[70vh] w-full object-cover" />
      )}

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

      {/* 继续阅读：下一篇（到底则回到最新一篇） */}
      {nextArticle && (
        <Link
          href={`/articles/${nextArticle.slug}`}
          className="group mt-12 block bg-[var(--color-accent)] p-6 text-[var(--color-onyx)] transition-transform hover:-translate-y-1 lg:p-10"
        >
          <span className="text-sm font-black tracking-[0.3em]">NEXT →</span>
          <span className="mt-3 block font-display text-3xl font-black leading-tight [text-wrap:balance] lg:text-5xl">
            <TranslatedText text={nextArticle.title} />
          </span>
        </Link>
      )}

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
