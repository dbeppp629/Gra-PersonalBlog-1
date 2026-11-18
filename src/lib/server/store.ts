/**
 * 服务端数据访问层（仅在服务端使用）
 *
 * 使用 Node 内置 node:sqlite 访问 SQLite 数据库（表结构见 db.ts）：
 * - articles          用户新建/编辑过的文章
 * - article_stats     文章真实统计（浏览量、评分）
 * - drafts            草稿箱
 * - comments          访客评论
 * - comment_like_overrides  内置示例评论被点赞后的累计赞数
 * - deleted_comments  被博主删除的评论标记
 * - deleted_articles  被删除的内置文章标记
 *
 * 对外函数签名保持不变，上层 articles-server.ts 与 API 路由无需改动。
 */
import { getDb } from "@/lib/server/db";
import { sanitizeArticleHtml } from "@/lib/server/html";
import type { Article, Comment } from "@/lib/types";
import { formatDayKey } from "@/lib/utils";

/** 草稿结构 */
export interface ServerDraft {
  /** 草稿键：编辑中文章用 slug，新文章用 "new" */
  key: string;
  title: string;
  content: string;
  /** 标签 */
  tags: string[];
  /** 保存时间戳（毫秒） */
  savedAt: number;
}

/** 文章真实统计（覆盖内置文章的初始数值） */
export interface ArticleStats {
  /** 浏览量 */
  views: number;
  /** 平均评分（0-5） */
  rating: number;
  /** 评分人数 */
  ratingCount: number;
}

/** articles 表行结构 */
interface ArticleRow {
  slug: string;
  title: string;
  excerpt: string;
  content: string;
  coverImage: string | null;
  tags: string;
  authorName: string;
  authorAvatar: string | null;
  publishedAt: string;
  updatedAt: string | null;
  readingTime: number;
  views: number;
  rating: number;
  ratingCount: number;
  commentCount: number;
}

/** drafts 表行结构 */
interface DraftRow {
  key: string;
  title: string;
  content: string;
  tags: string;
  savedAt: number;
}

/** comments 表行结构 */
interface CommentRow {
  id: string;
  articleSlug: string;
  nickname: string;
  content: string;
  createdAt: string;
  likes: number;
  parentId: string | null;
  visitorId: string | null;
  quote: string | null;
  anchorId: string | null;
  isAuthor: number;
}

/** 安全解析标签 JSON（异常时返回空数组） */
function parseTags(raw: string): string[] {
  try {
    const value = JSON.parse(raw);
    return Array.isArray(value) ? value.filter((t) => typeof t === "string") : [];
  } catch {
    return [];
  }
}

/** 数据库行转 Article */
function toArticle(row: ArticleRow): Article {
  return {
    slug: row.slug,
    title: row.title,
    excerpt: row.excerpt,
    content: sanitizeArticleHtml(row.content),
    coverImage: row.coverImage ?? undefined,
    tags: parseTags(row.tags),
    author: {
      name: row.authorName,
      avatar: row.authorAvatar ?? undefined,
    },
    publishedAt: row.publishedAt,
    updatedAt: row.updatedAt ?? undefined,
    readingTime: row.readingTime,
    views: row.views,
    rating: row.rating,
    ratingCount: row.ratingCount,
    commentCount: row.commentCount,
  };
}

/* ---------- 用户文章 ---------- */

/** 读取全部用户文章（slug → Article） */
export async function readUserArticles(): Promise<Record<string, Article>> {
  const db = getDb();
  const rows = db.prepare("SELECT * FROM articles").all() as unknown as ArticleRow[];
  const map: Record<string, Article> = {};
  for (const row of rows) map[row.slug] = toArticle(row);
  return map;
}

/** 保存（新建或覆盖）一篇用户文章 */
export async function writeUserArticle(article: Article): Promise<void> {
  const db = getDb();
  db.prepare(
    `INSERT INTO articles
       (slug, title, excerpt, content, coverImage, tags, authorName, authorAvatar,
        publishedAt, updatedAt, readingTime, views, rating, ratingCount, commentCount)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(slug) DO UPDATE SET
       title = excluded.title,
       excerpt = excluded.excerpt,
       content = excluded.content,
       coverImage = excluded.coverImage,
       tags = excluded.tags,
       authorName = excluded.authorName,
       authorAvatar = excluded.authorAvatar,
       publishedAt = excluded.publishedAt,
       updatedAt = excluded.updatedAt,
       readingTime = excluded.readingTime,
       views = excluded.views,
       rating = excluded.rating,
       ratingCount = excluded.ratingCount,
       commentCount = excluded.commentCount`
  ).run(
    article.slug,
    article.title,
    article.excerpt,
    sanitizeArticleHtml(article.content),
    article.coverImage ?? null,
    JSON.stringify(article.tags),
    article.author.name,
    article.author.avatar ?? null,
    article.publishedAt,
    article.updatedAt ?? null,
    article.readingTime,
    article.views,
    article.rating,
    article.ratingCount,
    article.commentCount
  );
}

/** 读取已删除文章的 slug 列表（用于隐藏内置文章） */
export async function readDeletedSlugs(): Promise<string[]> {
  const db = getDb();
  const rows = db.prepare("SELECT slug FROM deleted_articles").all() as unknown as {
    slug: string;
  }[];
  return rows.map((r) => r.slug);
}

/**
 * 删除一篇文章
 * 删除用户文章或内置文章覆盖行，并统一写入删除标记，
 * 防止内置文章在覆盖行删除后重新出现。
 * 同一事务内清理关联的草稿与统计，保证一致性
 */
export async function deleteArticle(slug: string): Promise<void> {
  const db = getDb();
  db.exec("BEGIN IMMEDIATE");
  try {
    db.prepare("DELETE FROM articles WHERE slug = ?").run(slug);
    // 用户文章与内置文章的覆盖版本都记录删除标记，避免覆盖行删除后 mock 重新出现
    db.prepare("INSERT OR IGNORE INTO deleted_articles (slug) VALUES (?)").run(slug);
    db.prepare("DELETE FROM drafts WHERE key = ?").run(slug);
    db.prepare("DELETE FROM article_stats WHERE slug = ?").run(slug);
    db.exec("COMMIT");
  } catch (err) {
    db.exec("ROLLBACK");
    throw err;
  }
}

/* ---------- 草稿箱 ---------- */

/** 读取全部草稿 */
export async function readDrafts(): Promise<Record<string, ServerDraft>> {
  const db = getDb();
  const rows = db.prepare("SELECT * FROM drafts").all() as unknown as DraftRow[];
  const map: Record<string, ServerDraft> = {};
  for (const row of rows) {
    map[row.key] = {
      key: row.key,
      title: row.title,
      content: sanitizeArticleHtml(row.content),
      tags: parseTags(row.tags),
      savedAt: row.savedAt,
    };
  }
  return map;
}

/** 保存/更新一条草稿 */
export async function writeDraft(draft: ServerDraft): Promise<void> {
  const db = getDb();
  db.prepare(
    `INSERT INTO drafts (key, title, content, tags, savedAt)
     VALUES (?, ?, ?, ?, ?)
     ON CONFLICT(key) DO UPDATE SET
       title = excluded.title,
       content = excluded.content,
       tags = excluded.tags,
       savedAt = excluded.savedAt`
  ).run(
    draft.key,
    draft.title,
    sanitizeArticleHtml(draft.content),
    JSON.stringify(draft.tags),
    draft.savedAt
  );
}

/** 删除一条草稿 */
export async function deleteDraft(key: string): Promise<void> {
  const db = getDb();
  db.prepare("DELETE FROM drafts WHERE key = ?").run(key);
}

/* ---------- 文章真实统计（浏览量 / 评分） ---------- */

/** 读取全部文章统计（slug → 统计） */
export async function readStats(): Promise<Record<string, ArticleStats>> {
  const db = getDb();
  const rows = db
    .prepare("SELECT slug, views, rating, ratingCount FROM article_stats")
    .all() as unknown as (ArticleStats & { slug: string })[];
  const map: Record<string, ArticleStats> = {};
  for (const row of rows) {
    map[row.slug] = {
      views: row.views,
      rating: row.rating,
      ratingCount: row.ratingCount,
    };
  }
  return map;
}

/**
 * 浏览量 +1 并持久化
 * base 仅在表中还没有该文章时作为初始值；冲突时由 SQLite 原子递增，
 * 不覆盖并发写入的评分字段。
 */
export async function bumpArticleViews(
  slug: string,
  base: ArticleStats
): Promise<ArticleStats> {
  const db = getDb();
  const stats = db.prepare(
    `INSERT INTO article_stats (slug, views, rating, ratingCount)
     VALUES (?, ?, ?, ?)
     ON CONFLICT(slug) DO UPDATE SET
       views = article_stats.views + 1
     RETURNING views, rating, ratingCount`
  ).get(slug, base.views + 1, base.rating, base.ratingCount) as unknown as ArticleStats;

  // 同步记录当天浏览量，供工作台趋势图按天聚合
  db.prepare(
    `INSERT INTO article_daily_views (slug, day, views)
     VALUES (?, ?, 1)
     ON CONFLICT(slug, day) DO UPDATE SET views = views + 1`
  ).run(slug, formatDayKey(new Date()));

  return stats;
}

/** 读取 sinceDay（含）之后每天的浏览量合计（day → views） */
export async function readDailyViews(
  sinceDay: string
): Promise<Record<string, number>> {
  const db = getDb();
  const rows = db
    .prepare(
      `SELECT day, SUM(views) AS views
       FROM article_daily_views
       WHERE day >= ?
       GROUP BY day`
    )
    .all(sinceDay) as unknown as { day: string; views: number }[];
  const map: Record<string, number> = {};
  for (const row of rows) map[row.day] = Number(row.views);
  return map;
}

/** 新增一次评分并由 SQLite 基于当前行原子重算，避免并发评分或浏览量丢失 */
export async function addArticleRating(
  slug: string,
  value: number,
  base: ArticleStats
): Promise<ArticleStats> {
  const ratingCount = base.ratingCount + 1;
  const initialRating =
    Math.round(((base.rating * base.ratingCount + value) / ratingCount) * 10) / 10;
  const db = getDb();
  return db.prepare(
    `INSERT INTO article_stats (slug, views, rating, ratingCount)
     VALUES (?, ?, ?, ?)
     ON CONFLICT(slug) DO UPDATE SET
       rating = ROUND(
         (article_stats.rating * article_stats.ratingCount + ?) /
         (article_stats.ratingCount + 1),
         1
       ),
       ratingCount = article_stats.ratingCount + 1
     RETURNING views, rating, ratingCount`
  ).get(
    slug,
    base.views,
    initialRating,
    ratingCount,
    value
  ) as unknown as ArticleStats;
}

/* ---------- 访客评论 ---------- */

/** 读取全部访客评论（slug → 评论数组，最新在前） */
export async function readUserComments(): Promise<Record<string, Comment[]>> {
  const db = getDb();
  const rows = db
    .prepare("SELECT * FROM comments ORDER BY createdAt DESC")
    .all() as unknown as CommentRow[];
  const map: Record<string, Comment[]> = {};
  for (const row of rows) {
    const comment: Comment = {
      id: row.id,
      articleSlug: row.articleSlug,
      parentId: row.parentId ?? undefined,
      nickname: row.nickname,
      isAuthor: row.isAuthor === 1,
      content: row.content,
      quote: row.quote ?? undefined,
      anchorId: row.anchorId ?? undefined,
      createdAt: row.createdAt,
      likes: row.likes,
    };
    (map[row.articleSlug] ??= []).push(comment);
  }
  return map;
}

/** 读取被博主删除的评论 id（访客评论与内置示例评论） */
export async function readDeletedCommentIds(): Promise<string[]> {
  const db = getDb();
  const rows = db
    .prepare("SELECT id FROM deleted_comments")
    .all() as unknown as { id: string }[];
  return rows.map((r) => r.id);
}

/** 删除一条访客评论及其回复，返回是否真的删除了评论本身 */
export async function deleteUserComment(id: string): Promise<boolean> {
  const db = getDb();
  const result = db.prepare("DELETE FROM comments WHERE id = ?").run(id);
  if (Number(result.changes) === 0) return false;
  db.prepare("DELETE FROM comments WHERE parentId = ?").run(id);
  return true;
}

/** 删除某条评论下的所有回复（用于内置示例评论被删除时清理） */
export async function deleteCommentReplies(id: string): Promise<void> {
  const db = getDb();
  db.prepare("DELETE FROM comments WHERE parentId = ?").run(id);
}

/** 记录一条内置示例评论已被博主删除 */
export async function markCommentDeleted(id: string): Promise<void> {
  const db = getDb();
  db.prepare("INSERT OR IGNORE INTO deleted_comments (id) VALUES (?)").run(id);
}

/** 内置示例评论被点赞后的累计赞数（id → likes） */
export async function readCommentLikeOverrides(): Promise<Record<string, number>> {
  const db = getDb();
  const rows = db
    .prepare("SELECT id, likes FROM comment_like_overrides")
    .all() as unknown as { id: string; likes: number }[];
  const map: Record<string, number> = {};
  for (const row of rows) map[row.id] = row.likes;
  return map;
}

/**
 * 给已入库的访客评论点赞（或取消点赞）。
 * @param delta +1 点赞，-1 取消（取消时不低于 0）
 * 评论不在 comments 表时返回 null（内置示例评论走覆盖表）。
 */
export async function adjustUserCommentLike(
  id: string,
  delta: number
): Promise<number | null> {
  const db = getDb();
  const clamped = Math.max(-1, Math.min(1, delta)); // 防止随意放大
  const row = db
    .prepare(
      "UPDATE comments SET likes = MAX(0, likes + ?) WHERE id = ? RETURNING likes"
    )
    .get(clamped, id) as { likes: number } | undefined;
  return row?.likes ?? null;
}

/** @deprecated 新代码请用 adjustUserCommentLike(id, +1) */
export const incrementUserCommentLike = adjustUserCommentLike;

/**
 * 给内置示例评论点赞（或取消）。
 * @param delta +1 点赞，-1 取消
 */
export async function adjustMockCommentLike(
  id: string,
  baseLikes: number,
  delta: number
): Promise<number> {
  const db = getDb();
  const clamped = Math.max(-1, Math.min(1, delta));
  if (clamped > 0) {
    // 点赞：首次写入「示例基数 + 1」，之后在已保存的赞数上 +1
    const row = db
      .prepare(
        `INSERT INTO comment_like_overrides (id, likes)
         VALUES (?, ?)
         ON CONFLICT(id) DO UPDATE SET likes = comment_like_overrides.likes + 1
         RETURNING likes`
      )
      .get(id, baseLikes + 1) as { likes: number };
    return row.likes;
  } else {
    // 取消点赞（仅在已有覆盖记录时才减，不低于 0）
    const row = db
      .prepare(
        `UPDATE comment_like_overrides
         SET likes = MAX(0, likes - 1)
         WHERE id = ?
         RETURNING likes`
      )
      .get(id) as { likes: number } | undefined;
    // 没有覆盖记录说明只点过示例值里的那 1 赞（实际 +0），取消时保持 0
    return row?.likes ?? 0;
  }
}

/** @deprecated 新代码请用 adjustMockCommentLike(id, base, +1) */
export function incrementMockCommentLike(
  id: string,
  baseLikes: number
): Promise<number> {
  return adjustMockCommentLike(id, baseLikes, +1);
}

/** 读取访客上次使用的昵称（没有记录返回空串） */
export async function readVisitorNickname(visitorId: string): Promise<string> {
  const db = getDb();
  const row = db
    .prepare("SELECT nickname FROM visitors WHERE id = ?")
    .get(visitorId) as { nickname: string } | undefined;
  return row?.nickname ?? "";
}

/** 读取访客上次填写的邮箱（没有记录返回空串） */
export async function readVisitorEmail(visitorId: string): Promise<string> {
  const db = getDb();
  const row = db
    .prepare("SELECT email FROM visitors WHERE id = ?")
    .get(visitorId) as { email: string | null } | undefined;
  return row?.email ?? "";
}

/** 记录/更新匿名访客最近使用的昵称与邮箱 */
export async function upsertVisitor(
  visitorId: string,
  nickname: string,
  email?: string
): Promise<void> {
  const db = getDb();
  db.prepare(
    `INSERT INTO visitors (id, nickname, email, updatedAt)
     VALUES (?, ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET
       nickname = excluded.nickname,
       email = COALESCE(excluded.email, visitors.email),
       updatedAt = excluded.updatedAt`
  ).run(visitorId, nickname, email?.trim() || null, new Date().toISOString());
}

/**
 * 读取某条评论作者的邮箱（用于回复通知）。
 * 内置示例评论或未填写邮箱时返回空串。
 */
export async function readCommentEmail(id: string): Promise<string> {
  const db = getDb();
  const row = db
    .prepare("SELECT email FROM comments WHERE id = ?")
    .get(id) as { email: string | null } | undefined;
  return row?.email ?? "";
}

/** 追加一条评论 */
export async function appendUserComment(
  comment: Comment,
  visitorId?: string,
  email?: string
): Promise<void> {
  const db = getDb();
  db.prepare(
    `INSERT INTO comments (id, articleSlug, nickname, email, content, createdAt, likes, parentId, visitorId, quote, anchorId, isAuthor)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    comment.id,
    comment.articleSlug,
    comment.nickname,
    email?.trim() || null,
    comment.content,
    comment.createdAt,
    comment.likes,
    comment.parentId ?? null,
    visitorId ?? null,
    comment.quote ?? null,
    comment.anchorId ?? null,
    comment.isAuthor ? 1 : 0
  );
}

/* ---------- 邮件发送日志 ---------- */

/** 邮件发送日志条目 */
export interface MailLogEntry {
  id: string;
  /** 收件人 */
  toEmail: string;
  /** 邮件主题 */
  subject: string;
  /** 发送结果 */
  status: "sent" | "failed";
  /** 失败原因 */
  error?: string;
  /** 发送时间（ISO 字符串） */
  createdAt: string;
}

/** mail_logs 表行结构 */
interface MailLogRow {
  id: string;
  toEmail: string;
  subject: string;
  status: string;
  error: string | null;
  createdAt: string;
}

/** 写入一条发送日志 */
export async function appendMailLog(entry: MailLogEntry): Promise<void> {
  const db = getDb();
  db.prepare(
    `INSERT INTO mail_logs (id, toEmail, subject, status, error, createdAt)
     VALUES (?, ?, ?, ?, ?, ?)`
  ).run(
    entry.id,
    entry.toEmail,
    entry.subject.slice(0, 200),
    entry.status,
    entry.error ? entry.error.slice(0, 500) : null,
    entry.createdAt
  );
}

/** 读取最近的发送日志（最新在前） */
export async function readMailLogs(limit = 30): Promise<MailLogEntry[]> {
  const db = getDb();
  const rows = db
    .prepare("SELECT * FROM mail_logs ORDER BY createdAt DESC LIMIT ?")
    .all(limit) as unknown as MailLogRow[];
  return rows.map((row) => ({
    id: row.id,
    toEmail: row.toEmail,
    subject: row.subject,
    status: row.status === "sent" ? "sent" : "failed",
    error: row.error ?? undefined,
    createdAt: row.createdAt,
  }));
}

/** 统计发送结果：sinceIso 之后的数量 + 累计数量 */
export async function readMailStats(
  sinceIso: string
): Promise<{ sent: number; failed: number; sentTotal: number; failedTotal: number }> {
  const db = getDb();
  const recent = db
    .prepare(
      `SELECT status, COUNT(*) AS count FROM mail_logs
       WHERE createdAt >= ? GROUP BY status`
    )
    .all(sinceIso) as unknown as { status: string; count: number }[];
  const totals = db
    .prepare("SELECT status, COUNT(*) AS count FROM mail_logs GROUP BY status")
    .all() as unknown as { status: string; count: number }[];

  const pick = (rows: { status: string; count: number }[], status: string) =>
    Number(rows.find((row) => row.status === status)?.count ?? 0);

  return {
    sent: pick(recent, "sent"),
    failed: pick(recent, "failed"),
    sentTotal: pick(totals, "sent"),
    failedTotal: pick(totals, "failed"),
  };
}

/* ---------- 应用元数据（app_meta） ---------- */

/** 读取应用元数据 */
export async function readAppMeta(key: string): Promise<string | null> {
  const db = getDb();
  const row = db.prepare("SELECT value FROM app_meta WHERE key = ?").get(key) as
    | { value: string }
    | undefined;
  return row?.value ?? null;
}

/** 写入应用元数据 */
export async function writeAppMeta(key: string, value: string): Promise<void> {
  const db = getDb();
  db.prepare("INSERT OR REPLACE INTO app_meta (key, value) VALUES (?, ?)").run(
    key,
    value
  );
}

/** 删除应用元数据 */
export async function deleteAppMeta(key: string): Promise<void> {
  const db = getDb();
  db.prepare("DELETE FROM app_meta WHERE key = ?").run(key);
}

/** 批量写入应用元数据（同一事务，避免部分成功） */
export async function writeAppMetaBatch(
  entries: Record<string, string>
): Promise<void> {
  const db = getDb();
  db.exec("BEGIN IMMEDIATE");
  try {
    const statement = db.prepare(
      "INSERT OR REPLACE INTO app_meta (key, value) VALUES (?, ?)"
    );
    for (const [key, value] of Object.entries(entries)) {
      statement.run(key, value);
    }
    db.exec("COMMIT");
  } catch (err) {
    db.exec("ROLLBACK");
    throw err;
  }
}

/** 批量删除应用元数据（同一事务） */
export async function deleteAppMetaBatch(keys: string[]): Promise<void> {
  const db = getDb();
  db.exec("BEGIN IMMEDIATE");
  try {
    const statement = db.prepare("DELETE FROM app_meta WHERE key = ?");
    for (const key of keys) statement.run(key);
    db.exec("COMMIT");
  } catch (err) {
    db.exec("ROLLBACK");
    throw err;
  }
}

/**
 * 原子地占用一个递增计数器（防重放）
 * 仅当库中记录小于传入值时更新成功并返回 true。
 */
export async function claimAppMetaCounter(
  key: string,
  counter: number
): Promise<boolean> {
  const db = getDb();
  const result = db
    .prepare(
      `INSERT INTO app_meta (key, value) VALUES (?, ?)
       ON CONFLICT(key) DO UPDATE SET value = excluded.value
       WHERE CAST(app_meta.value AS INTEGER) < CAST(excluded.value AS INTEGER)`
    )
    .run(key, String(counter));
  return Number(result.changes) > 0;
}

/* ---------- 文章表情（替换旧星级评分） ---------- */

/**
 * 文章表情统计结果：emoji → 累计人次
 */
export type ArticleEmojis = Record<string, number>;

/** 合法表情白名单（与组件保持一致，防脏数据） */
export const VALID_EMOJIS = ["👍", "❤️", "😂", "🤔", "😢", "🔥"];

/** 读取某篇文章的所有表情累计 */
export async function readArticleEmojis(slug: string): Promise<ArticleEmojis> {
  const db = getDb();
  const rows = db
    .prepare("SELECT emoji, count FROM article_emojis WHERE slug = ?")
    .all(slug) as unknown as { emoji: string; count: number }[];
  const map: ArticleEmojis = {};
  for (const row of rows) {
    if (VALID_EMOJIS.includes(row.emoji)) {
      map[row.emoji] = row.count;
    }
  }
  return map;
}

/** 给某篇文章 +1 一个表情（upsert，自动原子递增） */
export async function incrementArticleEmoji(
  slug: string,
  emoji: string
): Promise<number | null> {
  if (!VALID_EMOJIS.includes(emoji)) return null;
  const db = getDb();
  const row = db
    .prepare(
      `INSERT INTO article_emojis (slug, emoji, count)
       VALUES (?, ?, 1)
       ON CONFLICT(slug, emoji) DO UPDATE SET count = article_emojis.count + 1
       RETURNING count`
    )
    .get(slug, emoji) as { count: number } | undefined;
  return row?.count ?? null;
}

/**
 * 给某篇文章 -1 一个表情（取消）。
 * 不允许 count 跌破 0；减到 0 时保留该主键记录（count=0）。
 */
export async function decrementArticleEmoji(
  slug: string,
  emoji: string
): Promise<number | null> {
  if (!VALID_EMOJIS.includes(emoji)) return null;
  const db = getDb();
  const row = db
    .prepare(
      `UPDATE article_emojis
       SET count = MAX(0, count - 1)
       WHERE slug = ? AND emoji = ?
       RETURNING count`
    )
    .get(slug, emoji) as { count: number } | undefined;
  return row?.count ?? null; // 没记录时返回 null（说明没人投过）
}
