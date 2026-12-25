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
  savedAt: string;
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

export function transaction<T>(work: () => T): T {
  const db = getDb();
  db.exec("BEGIN IMMEDIATE");
  try {
    const result = work();
    db.exec("COMMIT");
    return result;
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}

export async function readUserArticles(slug?: string): Promise<Record<string, Article>> {
  const query = getDb().prepare(`
    SELECT a.*,u.name AS authorName,nullif(u.avatar,'') AS authorAvatar,
      s.views,s.rating,s.ratingCount,
      (SELECT count(*) FROM comments WHERE articleId=a.id AND deletedAt IS NULL) AS commentCount,
      (SELECT json_group_array(t.name ORDER BY r.position)
        FROM article_tags r JOIN tags t ON t.id=r.tagId WHERE r.articleId=a.id) AS tags
    FROM articles a JOIN users u ON u.id=a.authorId JOIN article_stats s ON s.articleId=a.id
    WHERE a.deletedAt IS NULL ${slug === undefined ? "" : "AND a.slug=?"}`);
  const rows = (slug === undefined ? query.all() : query.all(slug)) as unknown as ArticleRow[];
  return Object.fromEntries(rows.map(row => [row.slug, toArticle(row)]));
}

export async function writeUserArticle(article: Article): Promise<void> {
  const db = getDb();
  transaction(() => {
    const avatar = article.author.avatar ?? "";
    db.prepare("INSERT OR IGNORE INTO users(name,avatar) VALUES (?,?)").run(article.author.name,avatar);
    const row = db.prepare(`
      INSERT INTO articles(slug,title,excerpt,content,coverImage,authorId,publishedAt,updatedAt,readingTime)
      VALUES (?,?,?,?,?,(SELECT id FROM users WHERE name=? AND avatar=?),?,?,?)
      ON CONFLICT(slug) DO UPDATE SET
        title=excluded.title,excerpt=excluded.excerpt,content=excluded.content,
        coverImage=excluded.coverImage,authorId=excluded.authorId,publishedAt=excluded.publishedAt,
        updatedAt=excluded.updatedAt,readingTime=excluded.readingTime
      WHERE articles.deletedAt IS NULL RETURNING id`)
      .get(article.slug,article.title,article.excerpt,sanitizeArticleHtml(article.content),
        article.coverImage ?? null,article.author.name,avatar,article.publishedAt,
        article.updatedAt ?? null,article.readingTime);
    if (!row) throw new Error("文章已删除");
    db.prepare("INSERT OR IGNORE INTO article_stats(articleId,views,rating,ratingCount) VALUES (?,?,?,?)")
      .run(row.id,article.views,article.rating,article.ratingCount);
    db.prepare("DELETE FROM article_tags WHERE articleId=?").run(row.id);
    const add = db.prepare("INSERT OR IGNORE INTO tags(name) VALUES (?)");
    const link = db.prepare("INSERT INTO article_tags SELECT ?,id,? FROM tags WHERE name=?");
    [...new Set(article.tags)].forEach((tag,index) => {
      add.run(tag);
      link.run(row.id,index,tag);
    });
    db.exec("DELETE FROM tags WHERE NOT EXISTS (SELECT 1 FROM article_tags WHERE tagId=tags.id)");
  });
}

export function removeArticleTag(name: string): number {
  const db = getDb();
  return transaction(() => {
    const result = db.prepare(`DELETE FROM article_tags WHERE tagId=(SELECT id FROM tags WHERE name=?)
      AND articleId IN (SELECT id FROM articles WHERE deletedAt IS NULL)`).run(name);
    db.prepare("DELETE FROM tags WHERE name=? AND NOT EXISTS (SELECT 1 FROM article_tags WHERE tagId=tags.id)").run(name);
    return Number(result.changes);
  });
}

export async function deleteArticle(slug: string): Promise<void> {
  getDb().prepare("UPDATE articles SET deletedAt=? WHERE slug=? AND deletedAt IS NULL")
    .run(new Date().toISOString(),slug);
}

export function restoreArticle(slug: string): boolean {
  return !!getDb().prepare("UPDATE articles SET deletedAt=NULL WHERE slug=? AND deletedAt IS NOT NULL AND legacyStub=0")
    .run(slug).changes;
}

/** 读取草稿 */
export async function readDrafts(): Promise<Record<string, ServerDraft>> {
  const db = getDb();
  const rows = db.prepare("SELECT * FROM drafts WHERE NOT EXISTS (SELECT 1 FROM articles WHERE slug=drafts.key AND deletedAt IS NOT NULL AND legacyStub=0)").all() as unknown as DraftRow[];
  const map: Record<string, ServerDraft> = {};
  for (const row of rows) {
    map[row.key] = {
      key: row.key,
      title: row.title,
      content: sanitizeArticleHtml(row.content),
      tags: parseTags(row.tags),
      savedAt: Date.parse(row.savedAt),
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
    new Date(draft.savedAt).toISOString()
  );
}

/** 删除一条草稿 */
export async function deleteDraft(key: string): Promise<void> {
  const db = getDb();
  db.prepare("DELETE FROM drafts WHERE key = ?").run(key);
}

/* ---------- 文章真实统计（浏览量 / 评分） ---------- */

export async function bumpArticleViews(slug: string): Promise<ArticleStats | undefined> {
  const db = getDb();
  return transaction(() => {
    const row = db.prepare(`UPDATE article_stats SET views=views+1
      WHERE articleId=(SELECT id FROM articles WHERE slug=? AND deletedAt IS NULL)
      RETURNING articleId,views,rating,ratingCount`).get(slug);
    if (!row) return undefined;
    db.prepare(`INSERT INTO article_daily_views(articleId,day,views) VALUES (?,?,1)
      ON CONFLICT(articleId,day) DO UPDATE SET views=views+1`).run(row.articleId,formatDayKey(new Date()));
    return { views: Number(row.views), rating: Number(row.rating), ratingCount: Number(row.ratingCount) };
  });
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

/* ---------- 访客评论 ---------- */

/** 读取指定文章或全部访客评论（slug → 评论数组，最新在前） */
export async function readUserComments(slug?: string): Promise<Record<string, Comment[]>> {
  const db = getDb();
  const query = db
    .prepare(`SELECT c.*,a.slug AS articleSlug,c.nicknameSnapshot AS nickname
      FROM comments c JOIN articles a ON a.id=c.articleId
      WHERE a.deletedAt IS NULL AND c.deletedAt IS NULL ${slug === undefined ? "" : "AND a.slug=?"}
      ORDER BY c.createdAt DESC`);
  const rows = (slug === undefined ? query.all() : query.all(slug)) as unknown as CommentRow[];
  const map: Record<string, Comment[]> = Object.create(null);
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

/** 删除一条访客评论及其回复，返回是否真的删除了评论本身 */
export async function deleteUserComment(id: string): Promise<boolean> {
  const db = getDb();
  const result = db.prepare(`WITH RECURSIVE thread(id) AS (
      SELECT id FROM comments WHERE id=? AND deletedAt IS NULL
      UNION SELECT c.id FROM comments c JOIN thread t ON c.parentId=t.id WHERE c.deletedAt IS NULL
    ) UPDATE comments SET deletedAt=?,deletedBy=? WHERE id IN thread`).run(id,new Date().toISOString(),id);
  return !!result.changes;
}

export function restoreComment(id: string): boolean {
  return !!getDb().prepare(`UPDATE comments SET deletedAt=NULL,deletedBy=NULL WHERE deletedBy=?
    AND EXISTS (SELECT 1 FROM comments root JOIN articles a ON a.id=root.articleId
      LEFT JOIN comments p ON p.id=root.parentId
      WHERE root.id=? AND a.deletedAt IS NULL AND p.deletedAt IS NULL)`).run(id,id).changes;
}

/** 投票记录和计数同事务提交，重复请求返回原计数。 */
export function setCommentLike(id: string, shareId: string | undefined, voter: string, liked: boolean) {
  return transaction(() => {
    const db = getDb();
    const share = shareId !== undefined;
    const row = share
      ? db.prepare(`SELECT c.likes FROM share_comments c JOIN shares s ON c.shareId=s.id
          WHERE c.id=? AND s.id=? AND c.deletedAt IS NULL AND s.deletedAt IS NULL`).get(id,shareId)
      : db.prepare(`SELECT c.likes FROM comments c JOIN articles a ON c.articleId=a.id
          WHERE c.id=? AND c.deletedAt IS NULL AND a.deletedAt IS NULL`).get(id);
    if (!row) return null;
    const votes = share ? "share_comment_votes" : "article_comment_votes";
    const changed = liked
      ? db.prepare(`INSERT OR IGNORE INTO ${votes}(commentId,voter) VALUES(?,?)`).run(id,voter)
      : db.prepare(`DELETE FROM ${votes} WHERE commentId=? AND voter=?`).run(id,voter);
    const count = Math.max(0, Number(row.likes) + (changed.changes ? liked ? 1 : -1 : 0));
    if (changed.changes) db.prepare(`UPDATE ${share ? "share_comments" : "comments"} SET likes=? WHERE id=?`).run(count,id);
    return count;
  });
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
export function upsertVisitor(
  visitorId: string,
  nickname: string,
  email?: string
): void {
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
    .prepare("SELECT emailSnapshot AS email FROM comments WHERE id = ? AND deletedAt IS NULL")
    .get(id) as { email: string | null } | undefined;
  return row?.email ?? "";
}

/** 只使用由服务端会话确认的访客标识。 */
function commentVisitor(comment: Comment, visitorId?: string, email?: string) {
  if (comment.isAuthor || !email) return null;
  const id = visitorId ?? crypto.randomUUID();
  upsertVisitor(id, comment.nickname, email);
  return id;
}

export function appendShareComment(shareId: string, comment: Comment, visitorId: string | undefined, email: string) {
  return transaction(() => {
    const visitor = commentVisitor(comment, visitorId, email);
    getDb().prepare(`INSERT INTO share_comments
      (id,shareId,parentId,nickname,email,content,createdAt,isAuthor,visitorId) VALUES (?,?,?,?,?,?,?,?,?)`)
      .run(comment.id, shareId, comment.parentId ?? null, comment.nickname, email || null,
        comment.content, comment.createdAt, comment.isAuthor ? 1 : 0, visitor);
    return visitor;
  });
}

/** 追加一条评论 */
export async function appendUserComment(
  comment: Comment,
  visitorId?: string,
  email?: string
): Promise<string | null> {
  const db = getDb();
  return transaction(() => {
    const article = db.prepare("SELECT id FROM articles WHERE slug=? AND deletedAt IS NULL").get(comment.articleSlug);
    if (!article) throw new Error("文章不存在");
    if (comment.parentId && !db.prepare(
      "SELECT 1 FROM comments WHERE id=? AND articleId=? AND deletedAt IS NULL"
    ).get(comment.parentId,article.id)) throw new Error("父评论不存在");
    const visitor = commentVisitor(comment, visitorId, email);
    db.prepare(`INSERT INTO comments
      (id,articleId,nicknameSnapshot,emailSnapshot,content,createdAt,likes,parentId,visitorId,quote,anchorId,isAuthor)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`).run(
      comment.id,article.id,comment.nickname,email?.trim() || null,comment.content,comment.createdAt,
      comment.likes,comment.parentId ?? null,visitor,comment.quote ?? null,comment.anchorId ?? null,
      comment.isAuthor ? 1 : 0
    );
    return visitor;
  });
}

/* ---------- 邮件发送日志 ---------- */

/** 邮件发送日志条目 */
export interface MailLogEntry {
  messageId?: string;
  smtpCode?: number;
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
  messageId: string | null;
  smtpCode: number | null;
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
    `INSERT INTO mail_logs (id, toEmail, subject, status, error, createdAt, messageId, smtpCode)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    entry.id,
    entry.toEmail,
    entry.subject.slice(0, 200),
    entry.status,
    entry.error ? entry.error.slice(0, 500) : null,
    entry.createdAt,
    entry.messageId ?? null,
    entry.smtpCode ?? null
  );
}

/** 读取最近的发送日志（最新在前） */
export async function readMailLogs(limit = 30,recipient="",status="",after=""): Promise<MailLogEntry[]> {
  const db = getDb();
  const rows = db
    .prepare("SELECT * FROM mail_logs WHERE instr(lower(toEmail),lower(?))>0 AND (?='' OR status=?) AND createdAt>=? ORDER BY createdAt DESC LIMIT ?")
    .all(recipient,status,status,after,limit) as unknown as MailLogRow[];
  return rows.map((row) => ({
    id: row.id,
    toEmail: row.toEmail,
    subject: row.subject,
    messageId: row.messageId ?? undefined,
    smtpCode: row.smtpCode ?? undefined,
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

/** 同一访客重复点击时，仅在投票状态变化后更新总数。 */
export function voteEmoji(slug: string, voter: string, emoji: string, add: boolean) {
  return transaction(() => {
    const db = getDb();
    const row = db.prepare("SELECT id FROM articles WHERE slug=? AND deletedAt IS NULL").get(slug);
    if (!row || !VALID_EMOJIS.includes(emoji)) return false;
    const result = db.prepare(add ? "INSERT OR IGNORE INTO emoji_votes VALUES(?,?,?)" :
      "DELETE FROM emoji_votes WHERE articleId=? AND emoji=? AND voter=?").run(row.id,emoji,voter);
    if (result.changes) db.prepare(`INSERT INTO article_emojis VALUES(?,?,?)
      ON CONFLICT(articleId,emoji) DO UPDATE SET count=max(0,count+?)`).run(row.id,emoji,add ? 1 : 0,add ? 1 : -1);
    return true;
  });
}

export async function readArticleEmojis(slug: string): Promise<ArticleEmojis> {
  const db = getDb();
  const rows = db
    .prepare("SELECT emoji, count FROM article_emojis WHERE articleId=(SELECT id FROM articles WHERE slug=? AND deletedAt IS NULL)")
    .all(slug) as unknown as { emoji: string; count: number }[];
  const map: ArticleEmojis = {};
  for (const row of rows) {
    if (VALID_EMOJIS.includes(row.emoji)) {
      map[row.emoji] = row.count;
    }
  }
  return map;
}

/** 整批校验后再修改，避免覆盖未提交的修改稿。 */
export function batchArticleTag(slugs:string[], tag:string, remove:boolean) {
  if (!Array.isArray(slugs) || !slugs.length || slugs.some(s=>typeof s!=="string" || !s)
    || new Set(slugs).size!==slugs.length || typeof tag!=="string" || !tag.trim() || tag.length>60
    || typeof remove!=="boolean") return {error:"请选择文章并填写有效标签"};
  tag=tag.trim();
  const db=getDb();
  return transaction(()=>{
    const lookup=db.prepare("SELECT a.id, d.key draft, count(r.tagId) n, max(r.position) pos, "+
      "max(t.name=?) present FROM articles a LEFT JOIN drafts d ON d.key=a.slug "+
      "LEFT JOIN article_tags r ON a.id=r.articleId LEFT JOIN tags t ON r.tagId=t.id "+
      "WHERE a.slug=? AND a.deletedAt IS NULL GROUP BY a.id");
    const edits=[];
    for(const slug of slugs){
      const row=lookup.get(tag,slug);
      if(!row)return {error:"文章列表已变化，请刷新后重试"};
      if(!!row.present!==remove)continue;
      if(row.draft)return {error:"选中文章有未提交的修改稿，请先处理修改稿"};
      if(!remove && Number(row.n)>=6)return {error:"选中文章已达 6 个标签上限，本次未修改"};
      edits.push(row);
    }
    if(!edits.length)return {count:0};
    if(!remove)db.prepare("INSERT OR IGNORE INTO tags(name) VALUES(?)").run(tag);
    const add=db.prepare("INSERT INTO article_tags SELECT ?,id,? FROM tags WHERE name=?");
    const unlink=db.prepare("DELETE FROM article_tags WHERE articleId=? AND tagId=(SELECT id FROM tags WHERE name=?)");
    for(const row of edits){
      if(remove)unlink.run(row.id,tag);
      else add.run(row.id,Number(row.pos??-1)+1,tag);
    }
    if(remove)db.prepare("DELETE FROM tags WHERE name=? AND NOT EXISTS (SELECT 1 FROM article_tags WHERE tagId=tags.id)").run(tag);
    return {count:edits.length};
  });
}
