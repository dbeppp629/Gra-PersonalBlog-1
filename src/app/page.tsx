import {frontPage,siteProfile} from "@/lib/server/site-profile";
/** 博客首页 */

import Link from "next/link";
import { getMergedArticles } from "@/lib/server/articles-server";
import { ArticleList } from "@/components/articles/article-list";
import { Pagination } from "@/components/articles/pagination";
import { MastheadMoon } from "@/components/layout/masthead-moon";
import { SearchTags } from "@/components/layout/search-tags";
import { T } from "@/lib/i18n";
import { searchSite } from "@/lib/server/site-search";
import { filterArticles, PAGE_SIZE } from "@/lib/article-list";



export default async function HomePage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const resolved = await searchParams;
  const get = (k: string) => {
    const v = resolved[k];
    return Array.isArray(v) ? v[0] : v;
  };

  const requestedPage = parseInt(get("page") || "1", 10);
  const page = Number.isNaN(requestedPage) ? 1 : Math.max(1, requestedPage);
  const tag = get("tag");
  const query = get("q")?.trim().toLowerCase();

  const profile = await siteProfile();
  const pinned = new Set([profile.first, profile.second, profile.third].filter(Boolean));
  const allArticles = filterArticles(await frontPage(await getMergedArticles(), profile), tag, query);

  const matches = query && !tag ? searchSite(allArticles, [], query) : null;
  const total = allArticles.length;
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const currentPage = Math.min(page, totalPages);
  const startIndex = (currentPage - 1) * PAGE_SIZE;
  const pagedArticles = allArticles.slice(startIndex, startIndex + PAGE_SIZE);

  const paginationQuery = { tag, q: query };

  return (
    <div>
      {/* 刊头：巨型字标 + 篇数贴纸；筛选时改为大标题 */}
      {tag || query ? (
        <>
          <header className="index-heading">
            <h1 className="mag-heading"><T k="filterResults" /></h1>
            <span>{total} <T k="articlesCount" /></span>
          </header>
          <div className="home-filter mb-10 flex flex-wrap items-center gap-x-6 gap-y-2 text-lg font-bold">
            {tag && <span><T k="tag" /> <span className="marker-title">#{tag}</span></span>}
            {query && <span><T k="searching" /> <span translate="no" className="marker-title break-all">{query}</span></span>}
            <Link href="/" className="text-[var(--color-primary)] ui-text-action"><T k="clear" /></Link>
          </div>
        </>
      ) : (
        <header className="masthead">
          <h1 className="masthead-title" aria-label="MOON">
            <span aria-hidden="true">M</span>
            <MastheadMoon />
            <span aria-hidden="true">ON</span>
          </h1>
          <div className="masthead-sticker" aria-hidden="true">
            <div><strong>{total}</strong><span><T k="articlesCount" /></span></div>
          </div>
        </header>
      )}

      {matches && currentPage === 1 && (
        <div className="mb-8 space-y-5">
          {!!matches.tags.length && <SearchTags results={matches} />}

        </div>
      )}
      {/* 文章列表 */}
      <div className="home-article-list">
        <ArticleList articles={pagedArticles} pinned={pinned} startIndex={tag || query ? undefined : startIndex} tag={tag} query={query} />
      </div>

      {/* 分页 */}
      <Pagination
        currentPage={currentPage}
        totalPages={totalPages}
        basePath="/"
        query={paginationQuery}
      />
    </div>
  );
}
