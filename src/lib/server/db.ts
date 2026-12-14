/**
 * SQLite 数据库连接与建表（仅服务端使用）
 *
 * 使用 Node.js 内置模块 node:sqlite（Node 22.5+ 提供，Node 24 已稳定）：
 * - 数据存储在标准 SQLite 文件 data/moon.db 中，可用任意 SQLite 工具查看
 * - 纯内置模块，无原生依赖，不需要额外安装驱动
 *
 * 表结构：
 * - articles          用户新建/编辑过的文章（同 slug 覆盖内置文章）
 * - article_stats     文章真实统计（浏览量、评分）
 * - article_daily_views 按天记录的浏览量（趋势图）
 * - drafts            草稿箱
 * - comments          访客评论
 * - comment_like_overrides  内置示例评论的点赞数（访客评论直接写 comments.likes）
 * - deleted_comments 被博主删除的评论标记
 * - deleted_articles  被删除的内置文章标记
 * - app_meta          一次性数据迁移标记
 */
import { DatabaseSync } from "node:sqlite";
import fs from "node:fs";
import path from "node:path";

/** 数据目录（项目根目录/data） */
export const DATA_DIR = path.join(process.cwd(), "data");
/** SQLite 数据库文件 */
const DB_FILE = path.join(DATA_DIR, "moon.db");

/**
 * 旧版本使用 data/*.json 存储，这里在首次建库时把已有数据导入，
 * 避免升级后数据丢失（全部使用 INSERT OR IGNORE，可重复执行）
 */
function importLegacyJson(db: DatabaseSync) {
  /** 读取 JSON 文件（不存在或损坏返回 null） */
  const readJson = (name: string) => {
    const file = path.join(DATA_DIR, name);
    if (!fs.existsSync(file)) return null;
    try {
      return JSON.parse(fs.readFileSync(file, "utf-8").replace(/^\uFEFF/, ""));
    } catch {
      return null;
    }
  };

  // 用户文章
  const articles = readJson("user-articles.json") as Record<string, any> | null;
  if (articles) {
    for (const a of Object.values(articles)) {
      if (!a?.slug) continue;
      db.prepare(
        `INSERT OR IGNORE INTO articles
         (slug, title, excerpt, content, coverImage, tags, authorName, authorAvatar,
          publishedAt, updatedAt, readingTime, views, rating, ratingCount, commentCount)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
        a.slug,
        a.title ?? "",
        a.excerpt ?? "",
        a.content ?? "",
        a.coverImage ?? null,
        JSON.stringify(a.tags ?? []),
        a.author?.name ?? "Moon",
        a.author?.avatar ?? null,
        a.publishedAt ?? new Date().toISOString(),
        a.updatedAt ?? null,
        a.readingTime ?? 1,
        a.views ?? 0,
        a.rating ?? 0,
        a.ratingCount ?? 0,
        a.commentCount ?? 0
      );
    }
  }

  // 文章统计
  const stats = readJson("stats.json") as Record<string, any> | null;
  if (stats) {
    for (const [slug, s] of Object.entries(stats)) {
      db.prepare(
        "INSERT OR IGNORE INTO article_stats (slug, views, rating, ratingCount) VALUES (?, ?, ?, ?)"
      ).run(slug, s?.views ?? 0, s?.rating ?? 0, s?.ratingCount ?? 0);
    }
  }

  // 草稿
  const drafts = readJson("drafts.json") as Record<string, any> | null;
  if (drafts) {
    for (const [key, d] of Object.entries(drafts)) {
      db.prepare(
        "INSERT OR IGNORE INTO drafts (key, title, content, tags, savedAt) VALUES (?, ?, ?, ?, ?)"
      ).run(
        key,
        d?.title ?? "",
        d?.content ?? "",
        JSON.stringify(d?.tags ?? []),
        d?.savedAt ?? Date.now()
      );
    }
  }

  // 评论
  const comments = readJson("comments.json") as Record<string, any> | null;
  if (comments) {
    for (const list of Object.values(comments)) {
      for (const c of (list as any[]) ?? []) {
        if (!c?.id) continue;
        db.prepare(
          "INSERT OR IGNORE INTO comments (id, articleSlug, nickname, content, createdAt, likes) VALUES (?, ?, ?, ?, ?, ?)"
        ).run(
          c.id,
          c.articleSlug ?? "",
          c.nickname ?? "匿名",
          c.content ?? "",
          c.createdAt ?? new Date().toISOString(),
          c.likes ?? 0
        );
      }
    }
  }

  // 已删除内置文章的标记
  const deleted = readJson("deleted-articles.json") as Record<string, any> | null;
  if (deleted) {
    for (const slug of Object.keys(deleted)) {
      db.prepare("INSERT OR IGNORE INTO deleted_articles (slug) VALUES (?)").run(slug);
    }
  }
}

/** 创建连接并建表 */
function createDb(): DatabaseSync {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  // 记录建库前文件是否存在：只有新建的库才需要导入旧 JSON 数据
  const isNewDatabase = !fs.existsSync(DB_FILE);
  const db = new DatabaseSync(DB_FILE);

  // 多个进程（构建时的 worker、并发请求）可能同时访问，遇到锁时等待而不是直接报错
  db.exec(`
    PRAGMA busy_timeout = 5000;
    PRAGMA journal_mode = DELETE;
  `);

  db.exec(`
    CREATE TABLE IF NOT EXISTS articles (
      slug         TEXT PRIMARY KEY,
      title        TEXT NOT NULL DEFAULT '',
      excerpt      TEXT NOT NULL DEFAULT '',
      content      TEXT NOT NULL DEFAULT '',
      coverImage   TEXT,
      tags         TEXT NOT NULL DEFAULT '[]',
      authorName   TEXT NOT NULL DEFAULT 'Moon',
      authorAvatar TEXT,
      publishedAt  TEXT NOT NULL,
      updatedAt    TEXT,
      readingTime  INTEGER NOT NULL DEFAULT 1,
      views        INTEGER NOT NULL DEFAULT 0,
      rating       REAL NOT NULL DEFAULT 0,
      ratingCount  INTEGER NOT NULL DEFAULT 0,
      commentCount INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS article_stats (
      slug        TEXT PRIMARY KEY,
      views       INTEGER NOT NULL DEFAULT 0,
      rating      REAL NOT NULL DEFAULT 0,
      ratingCount INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS article_daily_views (
      slug  TEXT NOT NULL,
      day   TEXT NOT NULL,
      views INTEGER NOT NULL DEFAULT 0,
      PRIMARY KEY (slug, day)
    );

    CREATE INDEX IF NOT EXISTS idx_daily_views_day ON article_daily_views (day);

    CREATE TABLE IF NOT EXISTS drafts (
      key     TEXT PRIMARY KEY,
      title   TEXT NOT NULL DEFAULT '',
      content TEXT NOT NULL DEFAULT '',
      tags    TEXT NOT NULL DEFAULT '[]',
      savedAt INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS comments (
      id          TEXT PRIMARY KEY,
      articleSlug TEXT NOT NULL,
      nickname    TEXT NOT NULL,
      email       TEXT,
      content     TEXT NOT NULL,
      createdAt   TEXT NOT NULL,
      likes       INTEGER NOT NULL DEFAULT 0,
      parentId    TEXT,
      visitorId   TEXT,
      quote       TEXT,
      anchorId    TEXT,
      isAuthor    INTEGER NOT NULL DEFAULT 0
    );

    CREATE INDEX IF NOT EXISTS idx_comments_article ON comments (articleSlug);

    CREATE TABLE IF NOT EXISTS visitors (
      id        TEXT PRIMARY KEY,
      nickname  TEXT NOT NULL,
      email     TEXT,
      updatedAt TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS comment_like_overrides (
      id    TEXT PRIMARY KEY,
      likes INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS deleted_comments (
      id TEXT PRIMARY KEY
    );

    CREATE TABLE IF NOT EXISTS deleted_articles (
      slug TEXT PRIMARY KEY
    );

    CREATE TABLE IF NOT EXISTS app_meta (
      key   TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS mail_logs (
      id        TEXT PRIMARY KEY,
      toEmail   TEXT NOT NULL,
      subject   TEXT NOT NULL,
      status    TEXT NOT NULL,
      error     TEXT,
      createdAt TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_mail_logs_created ON mail_logs (createdAt);
  `);

  // 仅首次建库时导入旧 JSON 数据，避免每次启动都重复读写
  if (isNewDatabase) importLegacyJson(db);
  return db;
}

// 开发环境热更新会反复执行模块，缓存在 globalThis 上避免重复打开数据库
const globalForDb = globalThis as unknown as {
  moonDb?: DatabaseSync;
  auxTablesReady?: boolean;
  commentSchemaVersion?: number;
  mailSchemaVersion?: number;
  emojiSchemaVersion?: number;
  seededViewsCleared?: boolean;
  mediaSchemaReady?: boolean;
  sharesSchemaReady?: boolean;
};

/** 评论表结构版本：新增列时递增，热更新后也能触发旧库迁移 */
const COMMENT_SCHEMA_VERSION = 4;
/** 文章表情表（替换旧星级评分） */
const EMOJI_SCHEMA_VERSION = 1;

/**
 * 已打开的连接不会重跑 createDb。旧库补建评论相关列与访客表。
 */
function ensureCommentSchema(db: DatabaseSync) {
  if ((globalForDb.commentSchemaVersion ?? 0) >= COMMENT_SCHEMA_VERSION) {
    return;
  }
  db.exec(`
    CREATE TABLE IF NOT EXISTS visitors (
      id        TEXT PRIMARY KEY,
      nickname  TEXT NOT NULL,
      email     TEXT,
      updatedAt TEXT NOT NULL
    );
  `);
  const columns = db
    .prepare("PRAGMA table_info(comments)")
    .all() as unknown as { name: string }[];
  const names = new Set(columns.map((column) => column.name));
  if (!names.has("parentId")) {
    db.exec("ALTER TABLE comments ADD COLUMN parentId TEXT");
  }
  if (!names.has("visitorId")) {
    db.exec("ALTER TABLE comments ADD COLUMN visitorId TEXT");
  }
  if (!names.has("quote")) {
    db.exec("ALTER TABLE comments ADD COLUMN quote TEXT");
  }
  if (!names.has("anchorId")) {
    db.exec("ALTER TABLE comments ADD COLUMN anchorId TEXT");
  }
  if (!names.has("isAuthor")) {
    db.exec("ALTER TABLE comments ADD COLUMN isAuthor INTEGER NOT NULL DEFAULT 0");
  }
  if (!names.has("email")) {
    db.exec("ALTER TABLE comments ADD COLUMN email TEXT");
  }
  // visitors 是后加的表，旧库可能缺少 email 列
  const visitorColumns = db
    .prepare("PRAGMA table_info(visitors)")
    .all() as unknown as { name: string }[];
  if (!visitorColumns.some((column) => column.name === "email")) {
    db.exec("ALTER TABLE visitors ADD COLUMN email TEXT");
  }
  globalForDb.commentSchemaVersion = COMMENT_SCHEMA_VERSION;
}

/**
 * 已打开的连接不会重跑 createDb。热更新后补建后加的表，避免旧进程缺表。
 */
function ensureAuxTables(db: DatabaseSync) {
  if (globalForDb.auxTablesReady) return;
  db.exec(`
    CREATE TABLE IF NOT EXISTS comment_like_overrides (
      id    TEXT PRIMARY KEY,
      likes INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS deleted_comments (
      id TEXT PRIMARY KEY
    );
    CREATE TABLE IF NOT EXISTS article_daily_views (
      slug  TEXT NOT NULL,
      day   TEXT NOT NULL,
      views INTEGER NOT NULL DEFAULT 0,
      PRIMARY KEY (slug, day)
    );
    CREATE INDEX IF NOT EXISTS idx_daily_views_day ON article_daily_views (day);

    CREATE TABLE IF NOT EXISTS mail_logs (
      id        TEXT PRIMARY KEY,
      toEmail   TEXT NOT NULL,
      subject   TEXT NOT NULL,
      status    TEXT NOT NULL,
      error     TEXT,
      createdAt TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_mail_logs_created ON mail_logs (createdAt);
  `);
  globalForDb.auxTablesReady = true;
}

/**
 * 已打开的连接不会重跑 createDb。热更新后补建邮件日志表，
 * 避免正在运行的进程缺少后加的表。
 */
function ensureMailSchema(db: DatabaseSync) {
  if ((globalForDb.mailSchemaVersion ?? 0) >= 1) return;
  db.exec(`
    CREATE TABLE IF NOT EXISTS mail_logs (
      id        TEXT PRIMARY KEY,
      toEmail   TEXT NOT NULL,
      subject   TEXT NOT NULL,
      status    TEXT NOT NULL,
      error     TEXT,
      createdAt TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_mail_logs_created ON mail_logs (createdAt);
  `);
  globalForDb.mailSchemaVersion = 1;
}

/**
 * 一次性迁移：清零历史演示浏览量。
 * 旧版本把 mock / stats.json 里的示例数值当作浏览量基数，不是真实访问；
 * 清零后浏览量只由真实访问累计。
 */
function ensureSeededViewsCleared(db: DatabaseSync) {
  if (globalForDb.seededViewsCleared) return;
  db.exec(`
    CREATE TABLE IF NOT EXISTS app_meta (
      key   TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );
  `);
  const done = db
    .prepare("SELECT 1 FROM app_meta WHERE key = ?")
    .get("seeded_views_cleared");
  if (!done) {
    db.exec("BEGIN IMMEDIATE");
    try {
      db.prepare("UPDATE article_stats SET views = 0").run();
      db.prepare("UPDATE articles SET views = 0").run();
      db.prepare("INSERT INTO app_meta (key, value) VALUES (?, ?)").run(
        "seeded_views_cleared",
        new Date().toISOString()
      );
      db.exec("COMMIT");
    } catch (err) {
      db.exec("ROLLBACK");
      throw err;
    }
  }
  globalForDb.seededViewsCleared = true;
}

/**
 * 文章表情表（首次建库时也一并创建）。
 * 按 (slug, emoji) 聚合累计次数，单条记录即"有多少人对此文章打了这个 emoji"。
 */
function ensureEmojiSchema(db: DatabaseSync) {
  if ((globalForDb.emojiSchemaVersion ?? 0) >= EMOJI_SCHEMA_VERSION) return;
  db.exec(`
    CREATE TABLE IF NOT EXISTS article_emojis (
      slug  TEXT NOT NULL,
      emoji TEXT NOT NULL,
      count INTEGER NOT NULL DEFAULT 0,
      PRIMARY KEY (slug, emoji)
    );
  `);
  globalForDb.emojiSchemaVersion = EMOJI_SCHEMA_VERSION;
}

/**
 * 媒体相关表：素材库、影片、歌单（热更新后也能补建）
 */
function ensureMediaSchema(db: DatabaseSync) {
  if (globalForDb.sharesSchemaReady) return;
  db.exec(`
    CREATE TABLE IF NOT EXISTS media (
      id           TEXT PRIMARY KEY,
      kind         TEXT NOT NULL,
      filename     TEXT NOT NULL,
      originalName TEXT NOT NULL,
      mime         TEXT NOT NULL,
      size         INTEGER NOT NULL DEFAULT 0,
      caption      TEXT NOT NULL DEFAULT '',
      inGallery    INTEGER NOT NULL DEFAULT 0,
      createdAt    TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_media_created ON media (createdAt);

    CREATE TABLE IF NOT EXISTS films (
      id        TEXT PRIMARY KEY,
      title     TEXT NOT NULL,
      note      TEXT NOT NULL DEFAULT '',
      source    TEXT NOT NULL,
      url       TEXT NOT NULL,
      poster    TEXT NOT NULL DEFAULT '',
      createdAt TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS tracks (
      id        TEXT PRIMARY KEY,
      neteaseId TEXT NOT NULL,
      title     TEXT NOT NULL,
      artist    TEXT NOT NULL DEFAULT '',
      note      TEXT NOT NULL DEFAULT '',
      createdAt TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS shares (
      id        TEXT PRIMARY KEY,
      kind      TEXT NOT NULL,
      text      TEXT NOT NULL DEFAULT '',
      url       TEXT NOT NULL DEFAULT '',
      title     TEXT NOT NULL DEFAULT '',
      createdAt TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_shares_created ON shares (createdAt);
  `);

  // 一次性迁移：把旧的相册 / 影片 / 歌单合并成“分享”
  const migrated = db.prepare("SELECT value FROM app_meta WHERE key = 'shares_migrated'").get();
  if (!migrated) {
    db.exec(`
      INSERT INTO shares (id, kind, text, url, title, createdAt)
        SELECT id, 'image', caption, '/api/media/file/' || filename, '', createdAt
        FROM media WHERE kind = 'image' AND inGallery = 1;
      INSERT INTO shares (id, kind, text, url, title, createdAt)
        SELECT id, CASE source WHEN 'local' THEN 'video' ELSE 'embed' END,
               CASE WHEN note != '' THEN note ELSE title END, url, title, createdAt
        FROM films;
      INSERT INTO shares (id, kind, text, url, title, createdAt)
        SELECT id, 'music', note, neteaseId,
               CASE WHEN artist != '' THEN title || ' · ' || artist ELSE title END, createdAt
        FROM tracks;
      INSERT INTO app_meta (key, value) VALUES ('shares_migrated', '1');
    `);
  }
  globalForDb.sharesSchemaReady = true;
}

/**
 * 获取数据库连接（懒加载）
 *
 * 延迟到真正读写数据时才连接，这样 Next.js 构建阶段
 * 加载路由模块不会触发建表与数据导入，避免多进程争抢数据库锁。
 */
export function getDb(): DatabaseSync {
  if (!globalForDb.moonDb) {
    globalForDb.moonDb = createDb();
  }
  ensureAuxTables(globalForDb.moonDb);
  ensureCommentSchema(globalForDb.moonDb);
  ensureMailSchema(globalForDb.moonDb);
  ensureSeededViewsCleared(globalForDb.moonDb);
  ensureEmojiSchema(globalForDb.moonDb);
  ensureMediaSchema(globalForDb.moonDb);
  return globalForDb.moonDb;
}
