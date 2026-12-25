import { getDb } from "@/lib/server/db";
import { transaction } from "@/lib/server/store";

function mask(email: string | null) {
  if (!email?.includes("@")) return "未留邮箱";
  return email[0] + "***" + email.slice(email.lastIndexOf("@"));
}

export function readerSummary(days: number, now = Date.now()) {
  const db = getDb();
  const since = new Date(days ? now - days * 86400000 : 0).toISOString();
  const until = new Date(now).toISOString();
  const activity = db.prepare(`
    WITH visible AS (
      SELECT c.visitorId,c.createdAt,c.isAuthor,c.content,0 shared FROM comments c
        JOIN articles a ON c.articleId=a.id WHERE c.deletedAt IS NULL AND a.deletedAt IS NULL
      UNION ALL
      SELECT c.visitorId,c.createdAt,c.isAuthor,c.content,1 FROM share_comments c
        JOIN shares s ON s.id=c.shareId WHERE c.deletedAt IS NULL AND s.deletedAt IS NULL
    )
    SELECT visitorId, isAuthor, max(createdAt) latest, substr(content,1,60) excerpt,
      sum(shared=0) articles, sum(shared=1) shares, count(DISTINCT date(createdAt,'+8 hours')) activeDays
    FROM visible WHERE createdAt BETWEEN ? AND ? GROUP BY visitorId,isAuthor
  `).all(since,until);
  const counts = new Map(activity.filter(r=>!r.isAuthor && r.visitorId).map(r=>[r.visitorId,r]));
  let articles = 0, shares = 0, author = 0;
  for (const row of activity) {
    if (row.isAuthor) author += Number(row.articles) + Number(row.shares);
    else {
      articles += Number(row.articles);
      shares += Number(row.shares);
    }
  }
  const readers = db.prepare("SELECT id,nickname,email,updatedAt,EXISTS(SELECT 1 FROM confirmed_readers WHERE visitorId=visitors.id) confirmed FROM visitors ORDER BY updatedAt DESC,id").all()
    .map(row => {
      const info = counts.get(row.id);
      return {
        confirmed:!!row.confirmed, id: String(row.id), nickname: String(row.nickname || "访客"), email: mask(row.email as string | null),
        updatedAt: String(row.updatedAt), latest: String(info?.latest ?? ""),
        excerpt: String(info?.excerpt ?? ""),
        articles: Number(info?.articles ?? 0), shares: Number(info?.shares ?? 0), activeDays: Number(info?.activeDays ?? 0),
      };
    }).sort((a,b)=>b.latest.localeCompare(a.latest));
  return { readers, articles, shares, author, active: counts.size, since, until };
}

export function anonymizeReader(id: string, version: string) {
  return transaction(() => {
    const db = getDb();
    if (!db.prepare("SELECT 1 FROM visitors WHERE id=? AND updatedAt=?").get(id,version)) return false;
    db.prepare(`DELETE FROM mail_queue WHERE json_extract(payload,'$.parentId') IN
      (SELECT id FROM comments WHERE visitorId=? UNION SELECT id FROM share_comments WHERE visitorId=?)
      OR json_extract(payload,'$.claim') IN (SELECT digest FROM reader_tokens WHERE visitorId=?)`).run(id,id,id);
    db.prepare("UPDATE comments SET nicknameSnapshot='匿名访客', emailSnapshot=NULL, visitorId=NULL WHERE visitorId=?").run(id);
    db.prepare("UPDATE share_comments SET nickname='匿名访客', email=NULL, visitorId=NULL WHERE visitorId=?").run(id);
    db.prepare("DELETE FROM visitor_sessions WHERE visitorId=?").run(id);
    db.prepare("DELETE FROM reader_tokens WHERE visitorId=?").run(id);
    db.prepare("DELETE FROM comment_review WHERE visitor=?").run(id);
    db.prepare("DELETE FROM visitors WHERE id=?").run(id);
    return true;
  });
}

export function commentProfile(comment:string){
  const row=getDb().prepare(`
    SELECT v.id,v.nickname,v.email,
      EXISTS(SELECT 1 FROM confirmed_readers WHERE visitorId=v.id) confirmed,
      EXISTS(SELECT 1 FROM reader_blocks WHERE visitor=v.id AND untilTime>?) blocked,
      (SELECT count(*) FROM comments WHERE visitorId=v.id AND deletedAt IS NULL) articles,
      (SELECT count(*) FROM share_comments WHERE visitorId=v.id AND deletedAt IS NULL) shares,
      max(coalesce((SELECT max(createdAt) FROM comments WHERE visitorId=v.id AND deletedAt IS NULL),''),
          coalesce((SELECT max(createdAt) FROM share_comments WHERE visitorId=v.id AND deletedAt IS NULL),'')) latest
    FROM visitors v WHERE v.id IN (
      SELECT visitorId FROM comments WHERE id=? AND deletedAt IS NULL AND isAuthor=0
      UNION ALL SELECT visitorId FROM share_comments WHERE id=? AND deletedAt IS NULL AND isAuthor=0
    )`).get(Date.now(),comment,comment);
  if(!row)return null;
  return {...row,email:mask(String(row.email??"")),confirmed:!!row.confirmed,blocked:!!row.blocked};
}
