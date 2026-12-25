import assert from "node:assert/strict";
import test from "node:test";
import { articleListHref, filterArticles, PAGE_SIZE } from "../src/lib/article-list.ts";

const tag = "100% 收藏";
const articles = Array.from({ length: PAGE_SIZE + 2 }, (_, i) => ({
  slug: "post-" + i, title: "MOON " + i, excerpt: "", tags: i ? [tag] : [],
}));

test("标签目录按筛选后的页码定位，标签只编码一次", () => {
  const source = { tag, category: "1" };
  const path = "/tags/" + encodeURIComponent(tag);
  assert.equal(articleListHref(articles, "post-15", source), path + "#article-post-15");
  assert.equal(articleListHref(articles, "post-16", source), path + "?page=2#article-post-16");
});

test("搜索结果保留查询条件和文章锚点", () => {
  assert.equal(filterArticles(articles, tag, "moon").length, 16);
  assert.equal(articleListHref(articles, "post-16", { q: " MOON " }), "/?q=moon&page=2#article-post-16");
});

test("文章移出标签后返回首页所在页", () => {
  assert.equal(articleListHref(articles, "post-16", { tag: "old" }), "/?page=2#article-post-16");
});
