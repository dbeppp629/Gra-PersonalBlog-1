/**
 * 文章列表：第一篇为头条，其余为错落的两列瓷砖
 */
import type { Article } from "@/lib/types";
import { ArticleCard, EmptyArticles } from "./article-card";

/**
 * @param articles 文章数组
 * @param startIndex 当前页第一篇之前的文章数，用于连续编号
 */
export function ArticleList({
  articles,
  startIndex = 0,
}: {
  articles: Article[];
  startIndex?: number;
}) {
  if (articles.length === 0) return <EmptyArticles />;

  const [first, ...rest] = articles;
  // 每 3 篇一组：两篇并排，再接一篇通栏色块，黑底与黄底交替
  const groups: Article[][] = [];
  for (let i = 0; i < rest.length; i += 3) groups.push(rest.slice(i, i + 3));
  return (
    <div>
      <ArticleCard article={first} variant="feature" index={startIndex + 1} />
      {groups.map((group, g) => {
        const base = startIndex + 2 + g * 3;
        return (
          <div key={g}>
            <div className="mag-grid">
              {group.slice(0, 2).map((article, i) => (
                <ArticleCard key={article.slug} article={article} index={base + i} />
              ))}
            </div>
            {group[2] && (
              <div className={`mag-wide-wrap ${g % 2 === 0 ? "is-ink" : "is-lime"}`}>
                <ArticleCard article={group[2]} variant="wide" index={base + 2} />
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}