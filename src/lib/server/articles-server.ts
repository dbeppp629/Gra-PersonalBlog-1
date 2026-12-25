import { cache } from "react";
/**
 * 服务端文章数据（仅在服务端使用）
 *
 * 全部数据来自 SQLite（data/moon.db）：
 * - 文章：articles 表；通过 deletedAt 过滤已删除的文章
 * - 评论：comments 表
 * - 统计：article_stats 表（浏览量、评分）实时叠加
 */
import {
  readUserArticles,
  VALID_EMOJIS,
  readUserComments,
  readDailyViews,
  deleteUserComment,
  bumpArticleViews,
  readAppMeta,
} from "@/lib/server/store";
import type { Article, Comment } from "@/lib/types";
import { getDb } from "@/lib/server/db";
import { deleteShareComment } from "@/lib/server/shares";
import { formatDayKey } from "@/lib/utils";

/** 工作台评论管理条目：评论 + 所属文章标题 */
export interface StudioComment extends Comment {
  articleTitle: string;
  visitorId?: string;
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

const requestArticles = cache(() => readUserArticles());

/**
 * 全部文章（按发布时间倒序；已删除的过滤掉）
 * 定时发布：默认只返回已到发布时间的文章，includeScheduled 供工作台使用
 */
export async function getMergedArticles(
  includeScheduled = false
): Promise<Article[]> {
  return Object.values(await requestArticles())
    .filter((article) => includeScheduled || !isScheduled(article))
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
  const [article] = Object.values(await readUserArticles(slug));
  if (!article) return undefined;
  if (!includeScheduled && isScheduled(article)) return undefined;
  return article;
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
  const stats = await bumpArticleViews(slug);
  if (!stats) return undefined;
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

export interface HotArticleItem {
  publishedAt: string;
  reactions: { emoji: string; count: number }[];
  slug: string;
  title: string;
  views: number;
  comments: number;
}

export async function getArticleRanking(): Promise<HotArticleItem[]> {
  const articles = await getMergedArticles();
  const reactions = new Map<string, HotArticleItem["reactions"]>();
  const rows = getDb().prepare(`
    SELECT a.slug, e.emoji, e.count FROM article_emojis e
    JOIN articles a ON a.id = e.articleId
    WHERE a.deletedAt IS NULL AND e.count > 0
    ORDER BY e.count DESC, e.emoji
  `).all() as { slug: string; emoji: string; count: number }[];
  for (const { slug, emoji, count } of rows) {
    if (!VALID_EMOJIS.includes(emoji)) continue;
    const list = reactions.get(slug) ?? [];
    list.push({ emoji, count });
    reactions.set(slug, list);
  }
  return articles
    .map((article) => ({
      publishedAt: article.publishedAt,
      reactions: reactions.get(article.slug) ?? [],
      slug: article.slug,
      title: article.title,
      views: article.views,
      comments: article.commentCount,
    }));
}

/**
 * 某篇文章的评论（来自 comments 表）
 * 按时间倒序（最新在前）
 */
export async function getCommentsForArticle(slug: string): Promise<Comment[]> {
  const comments = await readUserComments(slug);
  return comments[slug] ?? [];
}

/**
 * 工作台评论管理：全站评论，附带文章标题
 * 按时间倒序
 */
export async function getAllCommentsForStudio(): Promise<StudioComment[]> {
  const rows = getDb().prepare(`
    SELECT c.id,c.parentId,c.nicknameSnapshot nickname,c.visitorId,c.content,c.createdAt,c.isAuthor,c.likes,
      c.quote,c.anchorId,a.slug articleSlug,a.title articleTitle
    FROM comments c JOIN articles a ON c.articleId=a.id
    WHERE c.deletedAt IS NULL AND a.deletedAt IS NULL
    UNION ALL
    SELECT c.id,c.parentId,c.nickname,c.visitorId,c.content,c.createdAt,c.isAuthor,c.likes,
      NULL,NULL,'share:'||s.id,'分享 · '||coalesce(nullif(s.title,''),substr(s.text,1,48))
    FROM share_comments c JOIN shares s ON c.shareId=s.id
    WHERE c.deletedAt IS NULL AND s.deletedAt IS NULL
    ORDER BY createdAt DESC`).all();
  return rows.map(row => ({ ...row, isAuthor: Boolean(row.isAuthor) })) as unknown as StudioComment[];
}

/** 消息已读时间在 app_meta 中的键 */
const MESSAGES_READ_KEY = "studio_messages_read_at";
export async function unreadMessageIds(comments: StudioComment[], until: string) {
  const previous=await readAppMeta(MESSAGES_READ_KEY);
  const since=previous?Date.parse(previous):0;
  return comments.filter(c=>!c.isAuthor && c.content!=="此评论已撤回" &&
    Date.parse(c.createdAt)>since && c.createdAt<=until).map(c=>c.id);
}

// 只推进到列表获取时的时间。打开列表后才收到的留言继续计为未读。
export function markMessagesRead(until:string) {
  getDb().prepare(`INSERT INTO app_meta(key,value) VALUES(?,?)
    ON CONFLICT(key) DO UPDATE SET value=excluded.value WHERE value<excluded.value`).run(MESSAGES_READ_KEY,until);
}

/**
 * 删除一条评论及其回复。
 * 评论不存在时返回 false。
 */
export async function deleteCommentById(id: string): Promise<boolean> {
  return (await deleteUserComment(id)) || deleteShareComment(id);
}
