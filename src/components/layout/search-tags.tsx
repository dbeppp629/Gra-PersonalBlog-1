import Link from "next/link";
import type { SearchResults } from "@/lib/server/site-search";

export function SearchTags({ results, onPick }: { results: SearchResults; onPick?: () => void }) {
  const byTag = new Map<string, SearchResults["articles"]>();
  for (const article of results.articles) {
    for (const tag of article.tags) {
      const list = byTag.get(tag) ?? [];
      list.push(article);
      byTag.set(tag, list);
    }
  }
  return results.tags.map(tag => {
    const articles = byTag.get(tag) ?? [];
    return (
      <details key={tag} className="search-tag">
        <summary>#{tag}<small>{articles.length} 篇</small></summary>
        {articles.map(article => (
          <Link key={article.slug} href={"/articles/" + encodeURIComponent(article.slug)} onClick={onPick}>
            {article.title}
          </Link>
        ))}
      </details>
    );
  });
}
