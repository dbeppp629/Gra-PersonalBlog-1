import type { Article } from "@/lib/types";
import type { Share } from "./shares";
import { searchableBody } from "@/lib/article-list";

function snippet(value: string, query: string) {
  const index = value.toLowerCase().indexOf(query);
  if (index < 0) return "";
  const start = Math.max(0, index - 18);
  const end = index + query.length + 32;
  return (start ? "…" : "") + value.slice(start, end) + (value.length > end ? "…" : "");
}

export const categories: Record<Share["kind"], string[]> = {
  movie:["电影","影视","放映室","movie","movies","film","cinema"],
  game:["游戏","游戏库","电玩","game","games","gaming"],
  music:["音乐","歌曲","歌单","唱片","唱片架","听歌","music","song","songs"],
  link:["网络集","网站","网址","链接","网页","link","links","website"],
  image:["图片","相片","照片","摄影","相册","photo","image"],
  video:["视频","短片","video"],
  embed:["视频","短片","video"],
  text:["随记","文字","动态","随笔","随想","text"],
};

export function searchSite(articles: Article[], shares: Share[], term: string) {
  const q = term.trim().toLowerCase();
  const words = q.split(/\s+/);
  const categoryQuery = words.some(word => shares.some(s => categories[s.kind].includes(word)));
  const matches = (text: string) => text.toLowerCase().includes(q);
  const tags = new Set<string>();
  const hits = articles.flatMap(article => {
    const { slug, title, excerpt } = article;
    const matching = article.tags.filter(matches);
    matching.forEach(tag => tags.add(tag));
    const rank = matches(title) ? 0 : matching.length ? 1 : matches(excerpt) ? 2 : 3;
    const body = rank === 3 ? searchableBody(article.content) : "";
    const context = snippet(rank === 3 ? body : excerpt, q);
    return rank === 3 && !context ? [] : [{ slug, title, tags: matching, context, rank }];
  }).sort((a, b) => a.rank - b.rank);
  return {
    articles: hits,
    tags: Array.from(tags),
    categoryQuery,
    shares: shares.flatMap(s => {
      const a = s.attributes;
      const body = a?.spoiler ? "" : s.text;
      const fields = [s.title,body,s.detail,a?.category,a?.status,a?.platform,a?.year,s.kind==="link"?s.url:""].join(" ").toLowerCase();
      const aliases = categories[s.kind];
      const category = words.some(word=>aliases.includes(word));
      if (!words.every(word=>aliases.includes(word)||fields.includes(word))) return [];
      const context = category ? [aliases[0],a?.category,a?.platform,a?.year].filter(Boolean).join(" · ")
        : s.title && !a?.spoiler ? snippet(body,q) || snippet(s.url,q) : "";
      return [{id:s.id,title:s.title || snippet(body,q) || body || s.url || aliases[0],context,category}];
    }).sort((a,b)=>Number(b.category)-Number(a.category)),
  };
}

export type SearchResults = ReturnType<typeof searchSite>;
