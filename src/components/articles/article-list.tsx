/**
 * 文章列表：第一篇为头条，其余为错落的两列瓷砖
 */
import type { Article } from "@/lib/types";
import { ArticleCard, EmptyArticles } from "./article-card";

/**
 * @param articles 文章数组
 * @param startIndex 当前页第一篇之前的文章数，未传入时不显示编号
 */
export function ArticleList({
  articles,
  pinned,
  startIndex,
  tag,
  query,
  category,
}: {
  articles: Article[];
  pinned?: ReadonlySet<string>;
  startIndex?: number;
  tag?: string;
  query?: string;
  category?: boolean;
}) {
  if (articles.length === 0) return <EmptyArticles />;
  const source = new URLSearchParams();
  if (tag) source.set("tag", tag);
  if (query) source.set("q", query);
  if (category) source.set("category", "1");
  const suffix = source.size ? "?" + source : "";

  const numberAt = (position: number) => startIndex === undefined ? undefined : startIndex + position;
  const [first, ...rest] = articles;
  // 每 3 篇一组：两篇并排，再接一篇通栏色块，黑底与黄底交替
  const groups: Article[][] = [];
  for (let i = 0; i < rest.length; i += 3) groups.push(rest.slice(i, i + 3));
  return (
    <div>
      <ArticleCard article={first} pinned={pinned?.has(first.slug)} suffix={suffix} variant="feature" index={numberAt(1)} />
      {groups.map((group, g) => {
        const base = 2 + g * 3;
        return (
          <div key={g}>
            <div className="mag-grid">
              {group.slice(0, 2).map((article, i) => (
                <ArticleCard key={article.slug} article={article} pinned={pinned?.has(article.slug)} suffix={suffix} index={numberAt(base + i)} />
              ))}
            </div>
            {group[2] && (
              <div className={`mag-wide-wrap ${g % 2 === 0 ? "is-ink" : "is-lime"}`}>
                <ArticleCard article={group[2]} pinned={pinned?.has(group[2].slug)} suffix={suffix} variant="wide" index={numberAt(base + 2)} />
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
