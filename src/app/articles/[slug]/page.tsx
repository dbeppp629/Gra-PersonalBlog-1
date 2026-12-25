import { cache } from "react";
import {MessageReturn} from "@/components/layout/message-return";
import {backToMessages} from "@/lib/message-links";
import {visitorPreferences} from "@/lib/server/visitor-center";
import {likedComments} from "@/lib/server/guest";
import {pinnedComment} from "@/lib/server/interaction";
import {frontPage} from "@/lib/server/site-profile";
import { guestId, guestCookie } from "@/lib/server/guest";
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
import { EditionLink } from "@/components/layout/edition-link";
import { notFound } from "next/navigation";
import { cookies } from "next/headers";
import { getMergedArticles, getMergedArticleBySlug, getCommentsForArticle } from "@/lib/server/articles-server";
import { readVisitorEmail, readVisitorNickname } from "@/lib/server/store";
import { isStudioAuthenticated } from "@/lib/server/auth";
import { T, TranslatedText } from "@/lib/i18n";
import { CommentSection } from "@/components/comments/comment-section";
import { CommentIdentityProvider } from "@/components/comments/comment-identity";
import { ArticleBody } from "@/components/articles/article-body";
import { Favorite } from "@/components/layout/favorites";
import { EmojiRate } from "@/components/rating/emoji-rate";
import { MediaEnhancer } from "@/components/articles/media-enhancer";
import { formatDate } from "@/lib/utils";
import { articleListHref } from "@/lib/article-list";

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
const readArticle = cache(getMergedArticleBySlug);

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const article = await readArticle(slug);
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
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { slug } = await params;
  const article = await readArticle(slug);

  // 文章不存在时返回 404
  if (!article) {
    notFound();
  }

  // 评论：内置示例评论 + 访客提交（真实持久化）
  const [comments, articles, source] = await Promise.all([
    getCommentsForArticle(slug), getMergedArticles(), searchParams,
  ]);
  const backHref = articleListHref(await frontPage(articles), slug, source);

  const jar = await cookies();
  const visitorId = guestId(jar.get(guestCookie)?.value);
  const visitorNickname = visitorId ? await readVisitorNickname(visitorId) : "";
  const visitorEmail = visitorId ? await readVisitorEmail(visitorId) : "";

  // 博主本人登录后浏览：评论以“博主”身份发表并展示作者标识
  const isBlogger = await isStudioAuthenticated();
  const inbox=isBlogger?backToMessages(source):undefined;
  const pin=pinnedComment(slug);
  const formNickname = isBlogger ? "博主" : visitorNickname;

  return (
    <CommentIdentityProvider preferences={await visitorPreferences(visitorId,slug)} initialLikes={likedComments(visitorId,slug)}
      initialNickname={formNickname}
      initialEmail={isBlogger ? "" : visitorEmail}
      isBlogger={isBlogger}
    >
      <article id="article-content" className="reading-sheet" aria-labelledby="reading-title">
        <header className="reading-head">
          <div className="reading-folio">
            {inbox?<MessageReturn inbox={inbox}/>:<EditionLink href={backHref} className="reading-back">
              <T k="back" />
            </EditionLink>}
            <time className="mag-meta" dateTime={article.publishedAt}>{formatDate(article.publishedAt)}</time>
          </div>
          <h1 id="reading-title" className="reading-title">
            <span className="marker-title"><TranslatedText text={article.title} /></span>
          </h1>
          {article.tags.length > 0 && (
            <div className="reading-byline">
              {article.tags.map(tag => (
                <Link key={tag} href={`/tags/${encodeURIComponent(tag)}`} className="article-tag">
                  <TranslatedText text={tag} />
                </Link>
              ))}
            </div>
          )}
          {article.excerpt && (
            <p className="reading-excerpt"><TranslatedText text={article.excerpt} /></p>
          )}
        </header>

        {article.coverImage && (
          // eslint-disable-next-line @next/next/no-img-element
          <img className="reading-cover" src={article.coverImage} alt="" />
        )}

        <ArticleBody
          html={article.content}
          articleSlug={article.slug}
        />
        <MediaEnhancer />
      </article>

      <section className="article-actions" aria-labelledby="reactions-heading">
        <div className="interaction-heading">
          <h2 id="reactions-heading">读后感受</h2>
          <Favorite href={"/articles/"+encodeURIComponent(article.slug)} title={article.title}/>
        </div>
        <EmojiRate articleSlug={article.slug} />
      </section>

      {/* 评论区 */}
      <CommentSection inbox={inbox} initialPin={pin}
        articleSlug={article.slug}
        initialComments={comments}
      />
    </CommentIdentityProvider>
  );
}
