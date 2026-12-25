import type { Article } from "./types";

export const PAGE_SIZE = 15;

/** 去掉富文本属性，保留行内加粗等格式两侧连续的文字。 */
export function searchableBody(html = "") {
  return html.replace(/<\/?(?:strong|em|span|a|b|i|u|s|code|mark)\b[^>]*>/gi, "")
    .replace(/<[^>]*>/g, " ").replace(/&nbsp;/gi, " ").replace(/\s+/g, " ").trim()
    .replaceAll("&amp;", "&").replaceAll("&lt;", "<").replaceAll("&gt;", ">");
}

export function filterArticles(articles: Article[], tag?: string, query?: string) {
  return articles.filter((a) =>
    (!tag || a.tags.includes(tag)) &&
    (!query || [a.title, a.excerpt, ...a.tags].some(text => text.toLowerCase().includes(query)) ||
      searchableBody(a.content).toLowerCase().includes(query))
  );
}

/** 与首页使用同一排序和筛选，文章增删后也能找到当前页。 */
export function articleListHref(
  articles: Article[],
  slug: string,
  source: Record<string, string | string[] | undefined>
) {
  const tag = typeof source.tag === "string" ? source.tag : undefined;
  const query = typeof source.q === "string" ? source.q.trim().toLowerCase() : undefined;
  const anchor = "#article-" + encodeURIComponent(slug);
  const index = filterArticles(articles, tag, query).findIndex(a => a.slug === slug);
  const target = new URLSearchParams();
  if (index >= 0) {
    if (tag && source.category === "1") {
      const page = Math.floor(index / PAGE_SIZE) + 1;
      return `/tags/${encodeURIComponent(tag)}${page > 1 ? "?page=" + page : ""}${anchor}`;
    }
    if (tag) target.set("tag", tag);
    if (query) target.set("q", query);
  }
  const position = index >= 0 ? index : articles.findIndex(a => a.slug === slug);
  const page = Math.floor(position / PAGE_SIZE) + 1;
  if (page > 1) target.set("page", String(page));
  return "/" + (target.size ? "?" + target : "") + anchor;
}
