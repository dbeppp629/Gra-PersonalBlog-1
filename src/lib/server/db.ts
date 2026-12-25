import { migrateArticles } from "./schema";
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

/** v0 兼容层，保留旧 JSON 导入和历史列升级。 */
function prepareLegacySchema(db: DatabaseSync) {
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

}
function ensureCommentSchema(db: DatabaseSync) {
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
}

function ensureEmojiSchema(db: DatabaseSync) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS article_emojis (
      slug  TEXT NOT NULL,
      emoji TEXT NOT NULL,
      count INTEGER NOT NULL DEFAULT 0,
      PRIMARY KEY (slug, emoji)
    );
  `);
}

/**
 * 媒体相关表：素材库、影片、歌单（热更新后也能补建）
 */
function ensureMediaSchema(db: DatabaseSync) {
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
}

function version(db: DatabaseSync) {
  return db.prepare("PRAGMA user_version").get()!.user_version;
}

function createDb() {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  const db = new DatabaseSync(DB_FILE);
  try {
    db.exec("PRAGMA busy_timeout=10000; PRAGMA foreign_keys=ON");
    const current = version(db);
    if (current === 3) return db;
    if (current !== 0 && current !== 1 && current !== 2) throw new Error("不支持的数据库版本");
    const hasTables = db.prepare("SELECT 1 FROM sqlite_schema WHERE type='table'").get();
    if (hasTables) {
      db.prepare("VACUUM INTO ?").run(DB_FILE + ".v" + current + "-" + crypto.randomUUID() + ".bak");
    }
    db.exec("BEGIN IMMEDIATE");
    // 其他 worker 可能已在等待写锁期间完成迁移。
    if (version(db) === 0) {
      // 未升级的旧库可能仍有独立的媒体或删除记录，避免静默丢失。
      for (const table of ["films", "tracks", "deleted_comments", "comment_like_overrides"]) {
        if (db.prepare("SELECT 1 FROM sqlite_schema WHERE type='table' AND name=?").get(table)
          && db.prepare(`SELECT 1 FROM ${table} LIMIT 1`).get()) {
          throw new Error("请先使用旧版本迁移历史数据：" + table);
        }
      }
      prepareLegacySchema(db);
      ensureCommentSchema(db);
      ensureEmojiSchema(db);
      ensureMediaSchema(db);
      if (!hasTables) importLegacyJson(db);
      if (hasTables && !db.prepare("SELECT 1 FROM app_meta WHERE key='shares_migrated'").get()) {
        db.exec(`INSERT OR IGNORE INTO shares (id, kind, text, url, title, createdAt)
          SELECT id, 'image', caption, '/api/media/file/' || filename, '', createdAt
          FROM media WHERE kind='image' AND inGallery=1`);
      }
      migrateArticles(db);
    } else if (version(db) === 1) {
      db.exec("ALTER TABLE comments ADD COLUMN deletedBy TEXT");
      db.exec("UPDATE comments SET deletedBy=id WHERE deletedAt IS NOT NULL");
    }
    if (version(db) !== 3) db.exec(`
      CREATE TABLE share_likes (
        shareId TEXT NOT NULL REFERENCES shares(id) ON DELETE CASCADE,
        visitorId TEXT NOT NULL,
        PRIMARY KEY (shareId, visitorId)
      );
      CREATE TABLE share_comments (
        id TEXT PRIMARY KEY,
        shareId TEXT NOT NULL REFERENCES shares(id) ON DELETE CASCADE,
        parentId TEXT,
        nickname TEXT NOT NULL,
        email TEXT,
        content TEXT NOT NULL,
        createdAt TEXT NOT NULL,
        isAuthor INTEGER NOT NULL DEFAULT 0,
        likes INTEGER NOT NULL DEFAULT 0,
        UNIQUE (shareId, id),
        FOREIGN KEY (shareId, parentId) REFERENCES share_comments(shareId, id) ON DELETE CASCADE
      );
      CREATE INDEX idx_share_comments_date ON share_comments(shareId, createdAt);
      PRAGMA user_version=3;
    `);
    if (db.prepare("PRAGMA foreign_key_check").get()) throw new Error("外键检查失败");
    db.exec("COMMIT");
    return db;
  } catch (error) {
    db.close(); // SQLite 自动回滚未提交的事务
    throw error;
  }
}

const cache = globalThis as typeof globalThis & { moonDbV3?: DatabaseSync };
let extensionsReady = false;
export function getDb(): DatabaseSync {
  const db = cache.moonDbV3 ??= createDb();
  if (!extensionsReady) {
    db.exec("BEGIN IMMEDIATE");
    try {
      db.exec(`
        CREATE TABLE IF NOT EXISTS recent_browsers(key TEXT PRIMARY KEY,day TEXT NOT NULL);
        CREATE INDEX IF NOT EXISTS recent_browsers_day ON recent_browsers(day);
        CREATE TABLE IF NOT EXISTS content_samples(
          session TEXT PRIMARY KEY,day TEXT NOT NULL,topic TEXT NOT NULL,mode TEXT NOT NULL,
          seconds INTEGER NOT NULL,finished INTEGER NOT NULL,liked INTEGER NOT NULL,
          commented INTEGER NOT NULL,opened INTEGER NOT NULL
        );
        CREATE INDEX IF NOT EXISTS samples_day ON content_samples(day);
        CREATE TABLE IF NOT EXISTS audience (
          browser TEXT PRIMARY KEY, lastDay TEXT NOT NULL, returnDay TEXT, interactionDay TEXT
        );
        CREATE INDEX IF NOT EXISTS audience_day ON audience(lastDay);
        CREATE TABLE IF NOT EXISTS activity(day TEXT,kind TEXT,label TEXT,n INTEGER,PRIMARY KEY(day,kind,label));
        CREATE TABLE IF NOT EXISTS visitor_sessions (
          digest TEXT PRIMARY KEY, visitorId TEXT NOT NULL, expires INTEGER NOT NULL
        );
        CREATE TABLE IF NOT EXISTS confirmed_readers (
          email TEXT PRIMARY KEY COLLATE NOCASE, visitorId TEXT NOT NULL UNIQUE REFERENCES visitors(id) ON DELETE CASCADE
        );
        CREATE TABLE IF NOT EXISTS reader_tokens (
          digest TEXT PRIMARY KEY, email TEXT NOT NULL, visitorId TEXT, topic TEXT, expires INTEGER NOT NULL
        );
        CREATE TABLE IF NOT EXISTS notification_mutes(email TEXT, topic TEXT, PRIMARY KEY(email,topic));
        CREATE TABLE IF NOT EXISTS comment_options(id TEXT PRIMARY KEY, notify INTEGER, withdrawn INTEGER DEFAULT 0);
        CREATE TABLE IF NOT EXISTS dismissed_comments(id TEXT PRIMARY KEY);
        CREATE TABLE IF NOT EXISTS comment_review(id TEXT PRIMARY KEY, visitor TEXT, payload TEXT, createdAt INTEGER);
        CREATE TABLE IF NOT EXISTS reader_blocks(visitor TEXT PRIMARY KEY, untilTime INTEGER);
        CREATE TABLE IF NOT EXISTS emoji_votes(
          articleId INTEGER REFERENCES articles(id) ON DELETE CASCADE, emoji TEXT, voter TEXT,
          PRIMARY KEY(articleId,emoji,voter)
        );
        CREATE TABLE IF NOT EXISTS action_limits(bucket TEXT PRIMARY KEY, expires INTEGER, total INTEGER);
        CREATE TABLE IF NOT EXISTS mail_queue (
          id TEXT PRIMARY KEY, payload TEXT NOT NULL, attempts INTEGER NOT NULL DEFAULT 0,
          dueAt INTEGER NOT NULL, leaseUntil INTEGER NOT NULL DEFAULT 0
        );
        CREATE INDEX IF NOT EXISTS mail_due ON mail_queue(dueAt);
        CREATE INDEX IF NOT EXISTS visitor_identity ON visitors(nickname, email COLLATE NOCASE);
        CREATE TABLE IF NOT EXISTS article_comment_votes (
          commentId TEXT REFERENCES comments(id) ON DELETE CASCADE, voter TEXT NOT NULL,
          PRIMARY KEY(commentId,voter)
        );
        CREATE TABLE IF NOT EXISTS share_comment_votes (
          commentId TEXT REFERENCES share_comments(id) ON DELETE CASCADE, voter TEXT NOT NULL,
          PRIMARY KEY(commentId,voter)
        );
      `);
      for (const [table, columns] of [
        ["reader_tokens", ["codeHash TEXT", "failures INTEGER NOT NULL DEFAULT 0"]],
        ["mail_logs", ["messageId TEXT", "smtpCode INTEGER"]],
      ] as const) {
        const existing = db.prepare("PRAGMA table_info(" + table + ")").all();
        for (const column of columns) {
          if (!existing.some(c => c.name === column.split(" ")[0])) db.exec("ALTER TABLE " + table + " ADD COLUMN " + column);
        }
      }
      db.exec("CREATE INDEX IF NOT EXISTS reader_claims ON reader_tokens(visitorId) WHERE topic IS NULL");
      for (const column of ["attributes TEXT NOT NULL DEFAULT '{}'","gallery TEXT NOT NULL DEFAULT '[]'","shelfOnly INTEGER NOT NULL DEFAULT 0","detail TEXT NOT NULL DEFAULT ''"]) {
        if (!db.prepare("PRAGMA table_info(shares)").all().some(c=>c.name===column.split(" ")[0])) db.exec("ALTER TABLE shares ADD COLUMN "+column);
      }
      if (!db.prepare("PRAGMA table_info(share_comments)").all().some(c => c.name === "visitorId")) {
        db.exec("ALTER TABLE share_comments ADD COLUMN visitorId TEXT REFERENCES visitors(id) ON DELETE SET NULL");
      }
      for (const [table, column] of [["shares","deletedAt"],["share_comments","deletedAt"],["share_comments","deletedBy"]]) {
        if (!db.prepare(`PRAGMA table_info(${table})`).all().some(c => c.name === column)) {
          db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} TEXT`);
        }
      }
      // 移除旧库中已停用的操作历史触发器。
      db.exec("DROP TRIGGER IF EXISTS share_update_log; DROP TRIGGER IF EXISTS article_update_log;");
      for (const table of ["articles", "shares", "comments", "share_comments"]) {
        db.exec(`DROP TRIGGER IF EXISTS ${table}_create_log; DROP TRIGGER IF EXISTS ${table}_trash_log;`);
      }
      db.exec("COMMIT");
      extensionsReady = true;
    } catch (error) {
      db.exec("ROLLBACK");
      throw error;
    }
  }
  return db;
}
