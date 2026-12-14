/**
 * 服务端文章数据（仅在服务端使用）
 *
 * 全部数据来自 SQLite（data/moon.db）：
 * - 文章：articles 表；已删除的 slug 由 deleted_articles 记录
 * - 评论：comments 表
 * - 统计：article_stats 表（浏览量、评分）实时叠加
 */
import {
  readUserArticles,
  readStats,
  readUserComments,
  readDeletedSlugs,
  readDailyViews,
  deleteUserComment,
  bumpArticleViews,
  readAppMeta,
  writeAppMeta,
  type ArticleStats,
} from "@/lib/server/store";
import type { Article, Comment } from "@/lib/types";
import { formatDayKey } from "@/lib/utils";

/** 工作台评论管理条目：评论 + 所属文章标题 */
export interface StudioComment extends Comment {
  articleTitle: string;
}

/** 把真实统计套用到文章上 */
function applyStats(
  article: Article,
  stats: Record<string, ArticleStats>,
  userComments: Record<string, Comment[]>
): Article {
  const s = stats[article.slug];
  return {
    ...article,
    views: s?.views ?? article.views,
    rating: s?.rating ?? article.rating,
    ratingCount: s?.ratingCount ?? article.ratingCount,
    // 评论数按数据库中的真实条数统计
    commentCount: userComments[article.slug]?.length ?? 0,
  };
}

/** 取文章的当前统计（供 +1 或评分时作为基数） */
function statsOf(article: Article): ArticleStats {
  return {
    views: article.views,
    rating: article.rating,
    ratingCount: article.ratingCount,
  };
}

/** 是否为尚未到发布时间的定时文章 */
export function isScheduled(article: Article, now = Date.now()): boolean {
  return new Date(article.publishedAt).getTime() > now;
}

/** 解析客户端提交的定时发布时间；调用方须拒绝无效的非空值 */
export function parsePublishAt(raw: unknown): Date | null {
  if (typeof raw !== "string" || !raw.trim()) return null;
  const date = new Date(raw);
  return Number.isNaN(date.getTime()) || date.getTime() <= Date.now()
    ? null
    : date;
}

/**
 * 全部文章（按发布时间倒序；已删除的过滤掉）
 * 定时发布：默认只返回已到发布时间的文章，includeScheduled 供工作台使用
 */
export async function getMergedArticles(
  includeScheduled = false
): Promise<Article[]> {
  const [userArticles, stats, userComments, deleted] = await Promise.all([
    readUserArticles(),
    readStats(),
    readUserComments(),
    readDeletedSlugs(),
  ]);
  const deletedSet = new Set(deleted);

  return Object.values(userArticles)
    .filter((article) => !deletedSet.has(article.slug))
    .filter((article) => includeScheduled || !isScheduled(article))
    .map((article) => applyStats(article, stats, userComments))
    .sort(
      (a, b) =>
        new Date(b.publishedAt).getTime() - new Date(a.publishedAt).getTime()
    );
}

/** 按 slug 取单篇文章（已删除的返回 undefined） */
export async function getMergedArticleBySlug(
  slug: string,
  includeScheduled = false
): Promise<Article | undefined> {
  const [userArticles, stats, userComments, deleted] = await Promise.all([
    readUserArticles(),
    readStats(),
    readUserComments(),
    readDeletedSlugs(),
  ]);
  if (deleted.includes(slug)) return undefined;
  const article = userArticles[slug];
  if (!article) return undefined;
  if (!includeScheduled && isScheduled(article)) return undefined;
  return applyStats(article, stats, userComments);
}

/**
 * 详情页访问：浏览量 +1 后返回最新文章
 * 文章不存在时返回 undefined
 */
export async function recordArticleView(
  slug: string
): Promise<Article | undefined> {
  const article = await getMergedArticleBySlug(slug);
  if (!article) return undefined;
  const stats = await bumpArticleViews(slug, statsOf(article));
  return { ...article, ...stats };
}

/** 趋势图统计粒度 */
export type TrendGranularity = "day" | "month" | "year";

/** 趋势图数据点（label 已按粒度格式化） */
export interface TrendPoint {
  label: string;
  value: number;
}

/** 本地月份键 YYYY-MM */
function monthKey(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
}

/**
 * 按粒度生成统计区间（均包含当前）与展示标签
 * 日：近 30 天；月：近 12 个月；年：近 5 年
 */
function trendKeys(granularity: TrendGranularity): {
  keys: string[];
  labels: string[];
  since: string;
} {
  const now = new Date();

  if (granularity === "month") {
    const keys: string[] = [];
    for (let i = 11; i >= 0; i--) {
      keys.push(monthKey(new Date(now.getFullYear(), now.getMonth() - i, 1)));
    }
    return {
      keys,
      labels: keys.map((key) => `${key.slice(2, 4)}/${key.slice(5)}`),
      since: `${keys[0]}-01`,
    };
  }

  if (granularity === "year") {
    const keys: string[] = [];
    for (let i = 4; i >= 0; i--) keys.push(String(now.getFullYear() - i));
    return { keys, labels: keys, since: `${keys[0]}-01-01` };
  }

  const keys: string[] = [];
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  start.setDate(start.getDate() - 29);
  for (let i = 0; i < 30; i++) {
    const d = new Date(start);
    d.setDate(start.getDate() + i);
    keys.push(formatDayKey(d));
  }
  return {
    keys,
    labels: keys.map((key) => key.slice(5)),
    since: keys[0],
  };
}

/** 浏览量趋势：按日/月/年聚合真实访问 */
export async function getViewTrend(
  granularity: TrendGranularity
): Promise<TrendPoint[]> {
  const { keys, labels, since } = trendKeys(granularity);
  const daily = await readDailyViews(since);
  const totals = new Map<string, number>();

  for (const [day, views] of Object.entries(daily)) {
    const key =
      granularity === "month"
        ? day.slice(0, 7)
        : granularity === "year"
          ? day.slice(0, 4)
          : day;
    totals.set(key, (totals.get(key) ?? 0) + views);
  }

  return keys.map((key, index) => ({
    label: labels[index],
    value: totals.get(key) ?? 0,
  }));
}

/** 文章发布趋势：按日/月/年统计 */
export async function getPublishTrend(
  granularity: TrendGranularity
): Promise<TrendPoint[]> {
  const { keys, labels } = trendKeys(granularity);
  const keySet = new Set(keys);
  const articles = await getMergedArticles();
  const counts = new Map<string, number>();

  for (const article of articles) {
    const date = new Date(article.publishedAt);
    const key =
      granularity === "month"
        ? monthKey(date)
        : granularity === "year"
          ? String(date.getFullYear())
          : formatDayKey(date);
    if (keySet.has(key)) counts.set(key, (counts.get(key) ?? 0) + 1);
  }

  return keys.map((key, index) => ({
    label: labels[index],
    value: counts.get(key) ?? 0,
  }));
}

/** 热点文章条目：浏览量 + 评论数综合热度 */
export interface HotArticleItem {
  slug: string;
  title: string;
  views: number;
  comments: number;
  score: number;
}

/**
 * 热点文章：浏览量权重 1、评论数权重 10，
 * 按综合热度倒序取前 5 篇
 */
export async function getHotArticles(limit = 5): Promise<HotArticleItem[]> {
  const articles = await getMergedArticles();
  return articles
    .map((article) => ({
      slug: article.slug,
      title: article.title,
      views: article.views,
      comments: article.commentCount,
    }))
    .map((item) => ({ ...item, score: item.views + item.comments * 10 }))
    .sort((a, b) => b.score - a.score)
    .slice(0, limit);
}

/**
 * 某篇文章的评论（来自 comments 表）
 * 按时间倒序（最新在前）
 */
export async function getCommentsForArticle(slug: string): Promise<Comment[]> {
  const userComments = await readUserComments();
  return [...(userComments[slug] ?? [])].sort(
    (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
  );
}

/**
 * 工作台评论管理：全站评论，附带文章标题
 * 按时间倒序
 */
export async function getAllCommentsForStudio(): Promise<StudioComment[]> {
  const [articles, userComments] = await Promise.all([
    getMergedArticles(true),
    readUserComments(),
  ]);
  const titles = new Map(articles.map((a) => [a.slug, a.title]));
  const list: StudioComment[] = [];

  for (const comments of Object.values(userComments)) {
    for (const comment of comments) {
      list.push({
        ...comment,
        articleTitle: titles.get(comment.articleSlug) ?? "（文章已删除）",
      });
    }
  }

  return list.sort(
    (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
  );
}

/** 消息已读时间在 app_meta 中的键 */
const MESSAGES_READ_KEY = "studio_messages_read_at";
/** 博主回复使用的昵称，不计入未读消息 */
const AUTHOR_NICKNAME = "博主";

/**
 * 未读消息数：
 * - 首次调用把当前时间记为已读，历史评论不再提示
 * - 只统计晚于已读时间、且非博主本人发布的评论
 */
export async function getUnreadCommentCount(): Promise<number> {
  const readAt = await readAppMeta(MESSAGES_READ_KEY);
  if (!readAt) {
    await writeAppMeta(MESSAGES_READ_KEY, new Date().toISOString());
    return 0;
  }
  const readTime = new Date(readAt).getTime();
  if (!Number.isFinite(readTime)) return 0;

  const comments = await getAllCommentsForStudio();
  const now = Date.now();
  return comments.filter((comment) => {
    if (comment.nickname === AUTHOR_NICKNAME) return false;
    const createdTime = new Date(comment.createdAt).getTime();
    // 忽略未来时间戳（历史种子数据的发布时间可能晚于当前时刻），避免角标永久无法清除
    return (
      Number.isFinite(createdTime) &&
      createdTime > readTime &&
      createdTime <= now
    );
  }).length;
}

/** 标记消息为已读（当前时间） */
export async function markMessagesRead(): Promise<void> {
  await writeAppMeta(MESSAGES_READ_KEY, new Date().toISOString());
}

/**
 * 删除一条评论及其回复。
 * 评论不存在时返回 false。
 */
export async function deleteCommentById(id: string): Promise<boolean> {
  return deleteUserComment(id);
}

/**
 * 点赞 / 取消点赞评论
 * @param delta +1 点赞；-1 取消
 */
export async function likeComment(
  id: string,
  delta: number = +1
): Promise<number | null> {
  const { adjustUserCommentLike } = await import("@/lib/server/store");
  return adjustUserCommentLike(id, delta >= 0 ? +1 : -1);
}
