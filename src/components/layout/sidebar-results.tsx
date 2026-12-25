import { useState } from "react";
import { SearchTags } from "./search-tags";
import Link from "next/link";
import { TranslatedText, useI18n } from "@/lib/i18n";
import type { SearchableArticle } from "./sidebar-search";

import type { SearchResults } from "@/lib/server/site-search";

type ResultsProps =
  | { kind: "search"; query: string; results: SearchResults; onPick: () => void }
  | { kind: "tag"; tag: string; articles: SearchableArticle[] };

function SearchPanel({ results, onPick }: { results: SearchResults; onPick: () => void }) {
  const groups = [
    { key: "articles", label: "文章" },
    { key: "shares", label: "分享" },
    { key: "tags", label: "标签" },
  ] as const;
  const available = groups.filter(group => results[group.key].length);
  const [selected, select] = useState<typeof groups[number]["key"]>();
  const preferred = results.categoryQuery && results.shares.length ? "shares" : available[0]?.key;
  const active = available.find(group => group.key === selected)?.key ?? preferred;
  if (!active) return <p className="result-empty" role="status">没有匹配的内容</p>;
  return (
    <div className="sidebar-results">
      <div className="search-groups" role="group" aria-label="搜索分类">
        {available.map(({ key, label }) => (
          <button type="button" key={key} aria-pressed={active === key} onClick={() => select(key)}>
            {label} {results[key].length}
          </button>
        ))}
      </div>
      <div className="search-hits" key={active}>
        {active === "tags" ? <SearchTags results={results} onPick={onPick} /> : results[active].map(hit => {
          const href = "slug" in hit ? "/articles/" + encodeURIComponent(hit.slug) : "/about?share=" + encodeURIComponent(hit.id);
          return (
            <Link key={href} href={href} onClick={onPick}>
              <strong>{hit.title}</strong>
              {hit.context && <span>{hit.context}</span>}
            </Link>
          );
        })}
      </div>
    </div>
  );
}

export function SidebarResults(props: ResultsProps) {
  const { t } = useI18n();
  const search = props.kind === "search";
  if (search) return <SearchPanel results={props.results} onPick={props.onPick} />;
  const articles = props.articles;
  const total = articles.length;

  return (
    <div className="sidebar-results">
      <div className="result-heading" role="status">
        <span>#{props.tag}</span>
        <span className="tl-rule" />
        <span className="result-count">
          {total} {t("articlesCount")}
        </span>
      </div>
      {total === 0 ? (
        <p className="result-empty">
          该标签下暂无文章
        </p>
      ) : (
        <ul className="result-list">
          {articles.map(article => {
            return (
              <li key={article.slug} className="tl-row">
                <Link
                  className="tl-link"
                  href={`/articles/${article.slug}`}
                >
                  <span className="tl-title">
                    <TranslatedText text={article.title} />
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
