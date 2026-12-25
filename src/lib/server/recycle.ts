import { getDb } from "@/lib/server/db";
import { transaction, restoreArticle, restoreComment } from "@/lib/server/store";

/** 同一批使用同一删除时间。列表过期时整批不动，避免部分删除。 */
export function trashBatch(kind: "article" | "share", ids: string[]) {
  if (!ids.length || new Set(ids).size !== ids.length) return false;
  return transaction(() => {
    const db = getDb();
    const [table, key] = kind === "article" ? ["articles", "slug"] : ["shares", "id"];
    const where = `deletedAt IS NULL AND ${key} IN (SELECT value FROM json_each(?))`;
    const values = JSON.stringify(ids);
    const count = db.prepare(`SELECT count(*) n FROM ${table} WHERE ${where}`).get(values)?.n;
    if (count !== ids.length) return false;
    db.prepare(`UPDATE ${table} SET deletedAt=? WHERE ${where}`).run(new Date().toISOString(), values);
    return true;
  });
}

export function listTrash() {
  return getDb().prepare(`
    SELECT 'article' kind,slug id,title,deletedAt,0 blocked FROM articles
      WHERE deletedAt IS NOT NULL AND legacyStub=0
    UNION ALL
    SELECT 'share',id,coalesce(nullif(title,''),nullif(text,''),url),deletedAt,0
      FROM shares WHERE deletedAt IS NOT NULL
    UNION ALL
    SELECT 'comment',c.id,c.nicknameSnapshot || ' · ' || c.content,c.deletedAt,
      a.deletedAt IS NOT NULL OR p.deletedAt IS NOT NULL
      FROM comments c JOIN articles a ON a.id=c.articleId LEFT JOIN comments p ON p.id=c.parentId
      WHERE c.deletedBy=c.id AND a.legacyStub=0
    UNION ALL
    SELECT 'reply',c.id,c.nickname || ' · ' || c.content,c.deletedAt,
      s.deletedAt IS NOT NULL OR p.deletedAt IS NOT NULL
      FROM share_comments c JOIN shares s ON s.id=c.shareId LEFT JOIN share_comments p ON p.id=c.parentId
      WHERE c.deletedBy=c.id
    ORDER BY deletedAt DESC
  `).all() as unknown as {
    kind: "article" | "share" | "comment" | "reply";
    id: string; title: string; deletedAt: string; blocked: number;
  }[];
}

export function restoreItem(kind: string, id: string) {
  if (kind === "article") return restoreArticle(id);
  if (kind === "comment") return restoreComment(id);
  if (kind === "share") return !!getDb().prepare(
    "UPDATE shares SET deletedAt=NULL WHERE id=? AND deletedAt IS NOT NULL"
  ).run(id).changes;
  if (kind !== "reply") return false;
  return !!getDb().prepare(`UPDATE share_comments SET deletedAt=NULL,deletedBy=NULL WHERE deletedBy=?
    AND EXISTS (SELECT 1 FROM share_comments root JOIN shares s ON s.id=root.shareId
      LEFT JOIN share_comments p ON p.id=root.parentId
      WHERE root.id=? AND s.deletedAt IS NULL AND p.deletedAt IS NULL)`).run(id,id).changes;
}

export const labels = { article: "文章", share: "分享", comment: "文章评论", reply: "分享评论" };

// 仅清除用户确认的那一次删除，防止旧标签页清除已恢复或再次删除的内容。
export function purgeItem(kind: string, id: string, deletedAt: string) {
  return transaction(() => {
    const db = getDb();
    if (!Object.hasOwn(labels, kind)) return false;
    const sql = {
      article: "DELETE FROM articles WHERE slug=? AND deletedAt=? AND legacyStub=0",
      share: "DELETE FROM shares WHERE id=? AND deletedAt=?",
      comment: "DELETE FROM comments WHERE id=? AND deletedAt=? AND deletedBy=id AND articleId IN (SELECT id FROM articles WHERE legacyStub=0)",
      reply: "DELETE FROM share_comments WHERE id=? AND deletedAt=? AND deletedBy=id",
    }[kind as keyof typeof labels];
    if (!db.prepare(sql).run(id,deletedAt).changes) return false;
    if (kind === "article") db.prepare("DELETE FROM drafts WHERE key=?").run(id);
    return true;
  });
}
