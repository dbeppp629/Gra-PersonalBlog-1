/**
 * 文章卡片 —— 杂志版式
 *
 * - feature：头条，巨型标题 + 大图（图片错位叠一块高亮色）
 * - tile：瓷砖，大号序号 + 倾斜图片 + 标题
 * 图片取封面，没有封面则取正文第一张图；都没有时只排版文字。
 */
import {EditionLink as Link} from "../layout/edition-link";
import { CardTitle } from "./card-title";
import type { Article } from "@/lib/types";
import { formatDate } from "@/lib/utils";
import { T, TranslatedText } from "@/lib/i18n";

/** 封面：优先 coverImage，其次正文首图 */
function pickCover(article: Article): string | undefined {
  if (article.coverImage) return article.coverImage;
  return /<img[^>]+src=["']([^"']+)["']/i.exec(article.content)?.[1];
}

export function ArticleCard({
  article,
  pinned,
  variant = "tile",
  index,
  suffix = "",
}: {
  article: Article;
  pinned?: boolean;
  variant?: "feature" | "tile" | "wide";
  /** 从 1 开始的展示序号 */
  index?: number;
  suffix?: string;
}) {
  const cover = pickCover(article);
  const no = index === undefined ? null : String(index).padStart(2, "0");
  const meta = (
    <p className="mag-meta">
      {formatDate(article.publishedAt)}
      {article.tags.slice(0, 2).map((tag) => (
        <em key={tag}>#<TranslatedText text={tag} /></em>
      ))}
    </p>
  );

  return (
    // data-article-* 供侧边栏时间轴扫描 DOM 构建同步条目
    <article
      id={`article-${article.slug}`}
      data-article-slug={article.slug}
      data-has-cover={article.coverImage ? "" : undefined}
      data-article-title={article.title}
      data-article-date={formatDate(article.publishedAt)}
      className={variant === "feature" ? "mag-feature" : variant === "wide" ? "mag-wide" : "mag-tile"}
    >
      <Link href={`/articles/${article.slug}${suffix}`} className="mag-link block">
        {variant === "feature" ? (
          <div className={`mag-feature-grid${cover ? " has-media" : ""}`}>
            {cover && (
              <div className="mag-feature-media">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={cover} alt="" loading="eager" />
              </div>
            )}
            <div className="mag-feature-text">
              {no && <div className="mag-feature-no" aria-hidden="true">{no}</div>}
              <CardTitle pinned={pinned} variant="feature" title={article.title} />
              <p className="mag-feature-excerpt"><TranslatedText text={article.excerpt} /></p>
              {meta}
            </div>
          </div>
        ) : variant === "wide" ? (
          <div className={`mag-wide-grid${cover ? " has-media" : ""}`}>
            <div className="mag-wide-text">
              {no && <span className="mag-wide-no" aria-hidden="true">{no}</span>}
              <CardTitle pinned={pinned} variant="wide" title={article.title} />
              <p className="mag-wide-excerpt"><TranslatedText text={article.excerpt} /></p>
              {meta}
            </div>
            {cover && (
              <div className="mag-wide-media">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={cover} alt="" loading="lazy" />
              </div>
            )}
          </div>
        ) : (
          <>
            {no && <span className="mag-tile-no" aria-hidden="true">{no}</span>}
            {cover && (
              <div className="mag-tile-media">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={cover} alt="" loading="lazy" />
              </div>
            )}
            <CardTitle pinned={pinned} variant="tile" title={article.title} />
            <p className="mag-tile-excerpt"><TranslatedText text={article.excerpt} /></p>
            {meta}
          </>
        )}
      </Link>
    </article>
  );
}

/** 空列表提示 */
export function EmptyArticles() {
  return (
    <p className="py-16 font-display text-3xl font-black"><T k="noArticles" /></p>
  );
}
