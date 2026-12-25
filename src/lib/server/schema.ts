import type { DatabaseSync } from "node:sqlite";

/** 在初始化事务内将旧表转换为 v2。异常由调用者统一回滚。 */
export function migrateArticles(db: DatabaseSync) {
  db.exec(`
    ALTER TABLE articles RENAME TO old_articles;
    ALTER TABLE article_stats RENAME TO old_stats;
    ALTER TABLE article_daily_views RENAME TO old_daily;
    ALTER TABLE article_emojis RENAME TO old_emojis;
    ALTER TABLE comments RENAME TO old_comments;
    ALTER TABLE drafts RENAME TO old_drafts;

    CREATE TABLE users (
      id INTEGER PRIMARY KEY,
      name TEXT NOT NULL,
      avatar TEXT NOT NULL DEFAULT '',
      UNIQUE(name, avatar)
    );
    INSERT INTO users(name, avatar)
      SELECT DISTINCT authorName, coalesce(authorAvatar,'') FROM old_articles;
    INSERT OR IGNORE INTO users(name) VALUES ('Moon');

    CREATE TABLE articles (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      slug TEXT NOT NULL UNIQUE,
      title TEXT NOT NULL DEFAULT '',
      excerpt TEXT NOT NULL DEFAULT '',
      content TEXT NOT NULL DEFAULT '',
      coverImage TEXT,
      authorId INTEGER NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
      publishedAt TEXT NOT NULL,
      updatedAt TEXT,
      readingTime INTEGER NOT NULL DEFAULT 1,
      deletedAt TEXT,
      legacyStub INTEGER NOT NULL DEFAULT 0 CHECK(legacyStub = 0 OR deletedAt IS NOT NULL)
    );
    INSERT INTO articles(slug,title,excerpt,content,coverImage,authorId,publishedAt,updatedAt,readingTime,deletedAt)
      SELECT a.slug,title,excerpt,content,coverImage,u.id,publishedAt,updatedAt,readingTime,
        CASE WHEN d.slug IS NOT NULL THEN strftime('%Y-%m-%dT%H:%M:%fZ','now') END
      FROM old_articles a JOIN users u ON u.name=a.authorName AND u.avatar=coalesce(a.authorAvatar,'')
      LEFT JOIN deleted_articles d ON d.slug=a.slug;

    -- 历史删除标记和孤立统计只保留关联，不允许恢复为可见文章。
    INSERT INTO articles(slug,authorId,publishedAt,deletedAt,legacyStub)
      SELECT slug,(SELECT id FROM users WHERE name='Moon' AND avatar=''),
        strftime('%Y-%m-%dT%H:%M:%fZ','now'),strftime('%Y-%m-%dT%H:%M:%fZ','now'),1
      FROM (SELECT slug FROM deleted_articles UNION SELECT slug FROM old_stats
        UNION SELECT slug FROM old_daily UNION SELECT slug FROM old_emojis
        UNION SELECT articleSlug FROM old_comments)
      WHERE slug NOT IN (SELECT slug FROM articles);

    CREATE TABLE article_stats (
      articleId INTEGER PRIMARY KEY REFERENCES articles(id) ON DELETE CASCADE,
      views INTEGER NOT NULL DEFAULT 0,
      rating REAL NOT NULL DEFAULT 0,
      ratingCount INTEGER NOT NULL DEFAULT 0
    );
    INSERT INTO article_stats
      SELECT a.id,coalesce(s.views,o.views,0),coalesce(s.rating,o.rating,0),
        coalesce(s.ratingCount,o.ratingCount,0)
      FROM articles a LEFT JOIN old_stats s USING(slug) LEFT JOIN old_articles o USING(slug);
    CREATE TABLE article_daily_views (
      articleId INTEGER NOT NULL REFERENCES articles(id) ON DELETE CASCADE,
      day TEXT NOT NULL, views INTEGER NOT NULL DEFAULT 0, PRIMARY KEY(articleId,day)
    );
    INSERT INTO article_daily_views SELECT a.id,d.day,d.views FROM old_daily d JOIN articles a USING(slug);
    CREATE TABLE article_emojis (
      articleId INTEGER NOT NULL REFERENCES articles(id) ON DELETE CASCADE,
      emoji TEXT NOT NULL, count INTEGER NOT NULL DEFAULT 0, PRIMARY KEY(articleId,emoji)
    );
    INSERT INTO article_emojis SELECT a.id,e.emoji,e.count FROM old_emojis e JOIN articles a USING(slug);

    CREATE TABLE tags(id INTEGER PRIMARY KEY, name TEXT NOT NULL UNIQUE);
    CREATE TABLE article_tags(
      articleId INTEGER NOT NULL REFERENCES articles(id) ON DELETE CASCADE,
      tagId INTEGER NOT NULL REFERENCES tags(id) ON DELETE CASCADE,
      position INTEGER NOT NULL, PRIMARY KEY(articleId,tagId)
    );
    CREATE INDEX idx_tag_articles ON article_tags(tagId,articleId);
    INSERT INTO tags(name) SELECT DISTINCT j.value FROM old_articles o,json_each(o.tags) j WHERE j.type='text';
    INSERT INTO article_tags
      SELECT a.id,t.id,min(j.key) FROM old_articles o JOIN articles a USING(slug)
      JOIN json_each(o.tags) j JOIN tags t ON t.name=j.value WHERE j.type='text' GROUP BY a.id,t.id;

    CREATE TABLE comments(
      id TEXT PRIMARY KEY NOT NULL,
      articleId INTEGER NOT NULL REFERENCES articles(id) ON DELETE CASCADE,
      nicknameSnapshot TEXT NOT NULL, emailSnapshot TEXT,
      content TEXT NOT NULL, createdAt TEXT NOT NULL, likes INTEGER NOT NULL DEFAULT 0,
      parentId TEXT, visitorId TEXT REFERENCES visitors(id) ON DELETE SET NULL,
      quote TEXT, anchorId TEXT, isAuthor INTEGER NOT NULL DEFAULT 0, deletedAt TEXT, deletedBy TEXT,
      UNIQUE(articleId,id),
      FOREIGN KEY(articleId,parentId) REFERENCES comments(articleId,id) ON DELETE CASCADE
    );
    INSERT INTO visitors(id,nickname,email,updatedAt)
      SELECT visitorId,nickname,email,max(createdAt) FROM old_comments
      WHERE visitorId IS NOT NULL AND isAuthor=0 AND visitorId NOT IN (SELECT id FROM visitors)
      GROUP BY visitorId;
    INSERT INTO comments
      SELECT c.id,a.id,c.nickname,c.email,c.content,c.createdAt,c.likes,p.id,v.id,c.quote,c.anchorId,c.isAuthor,
        NULL,NULL
      FROM old_comments c JOIN articles a ON a.slug=c.articleSlug
      LEFT JOIN old_comments p ON p.id=c.parentId AND p.articleSlug=c.articleSlug
      LEFT JOIN visitors v ON v.id=c.visitorId;

    CREATE TABLE drafts(
      key TEXT PRIMARY KEY, title TEXT NOT NULL DEFAULT '', content TEXT NOT NULL DEFAULT '',
      tags TEXT NOT NULL DEFAULT '[]', savedAt TEXT NOT NULL
    );
    INSERT INTO drafts SELECT key,title,content,tags,
      strftime('%Y-%m-%dT%H:%M:%fZ',savedAt/1000.0,'unixepoch') FROM old_drafts;

    DROP TABLE old_drafts;
    DROP TABLE old_comments;
    DROP TABLE old_daily;
    DROP TABLE old_stats;
    DROP TABLE old_emojis;
    DROP TABLE old_articles;
    DROP TABLE deleted_articles;
    CREATE INDEX idx_daily_views_day ON article_daily_views(day);
    CREATE INDEX idx_comments_article ON comments(articleId,deletedAt);
    CREATE INDEX idx_comments_parent ON comments(articleId,parentId);
    CREATE INDEX idx_comments_visitor ON comments(visitorId);
    CREATE INDEX idx_articles_author ON articles(authorId);
  `);
}
