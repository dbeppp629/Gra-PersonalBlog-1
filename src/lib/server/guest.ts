import { createHash, randomBytes, randomUUID } from "node:crypto";
import type { NextRequest, NextResponse } from "next/server";
import { getDb } from "./db";
import { getClientIp } from "./request-ip";

export const guestCookie = "moon_guest";
export const digest = (key: string) => createHash("sha256").update(key).digest("hex");

export function guestId(token?: string) {
  if (!token) return "";
  const row = getDb().prepare("SELECT visitorId FROM visitor_sessions WHERE digest=? AND expires>?")
    .get(digest(token),Date.now());
  return String(row?.visitorId ?? "");
}

export function session(request: NextRequest) {
  const old = request.cookies.get(guestCookie)?.value;
  const existing = guestId(old);
  const id = existing || randomUUID();
  return { id, attach(response: NextResponse, visitor = id) {
    if (!existing || visitor !== existing) {
      const db = getDb();
      const token = randomBytes(32).toString("hex");
      db.prepare("DELETE FROM visitor_sessions WHERE expires<=? OR digest=?").run(Date.now(),digest(old ?? ""));
      db.prepare("INSERT INTO visitor_sessions VALUES(?,?,?)").run(digest(token),visitor,Date.now()+31536000000);
      response.cookies.set(guestCookie,token,{ httpOnly:true, sameSite:"lax", secure:process.env.NODE_ENV==="production", path:"/",maxAge:31536000 });
    }
    return response;
  }};
}

export function limited(bucket: string, max: number, ms = 60000) {
  const db = getDb();
  const now = Date.now();
  db.prepare("DELETE FROM action_limits WHERE expires<=?").run(now);
  const row = db.prepare(`INSERT INTO action_limits VALUES(?,?,1)
    ON CONFLICT(bucket) DO UPDATE SET total=total+1 RETURNING total`).get(digest(bucket),now+ms);
  return Number(row?.total) > max;
}

export function tooFast(request: Request, id: string) {
  return limited("votes-ip:"+getClientIp(request),90) || limited("votes-id:"+id,36);
}

export function issueLink(email: string, visitor: string | null, topic: string | null) {
  const token = randomBytes(32).toString("hex");
  const db = getDb();
  db.prepare("DELETE FROM reader_tokens WHERE expires<=?").run(Date.now());
  db.prepare("INSERT INTO reader_tokens(digest,email,visitorId,topic,expires) VALUES(?,?,?,?,?)")
    .run(digest(token),email,visitor,topic,Date.now()+(topic ? 90*86400000 : 15*60000));
  return token;
}

export function consumeLink(token: string, device: string) {
  const db = getDb();
  const row = db.prepare("DELETE FROM reader_tokens WHERE digest=? AND expires>? AND (topic IS NOT NULL OR visitorId=?) RETURNING *").get(digest(token),Date.now(),device);
  if (!row) return null;
  if (row.topic) {
    db.prepare("INSERT OR IGNORE INTO notification_mutes VALUES(?,?)").run(row.email,row.topic);
    return { muted:true };
  }
  const email = String(row.email);
  if (row.visitorId !== device) return null;
  return confirmReader(email, device);
}

// 链接兼容与验证码共用身份恢复和本机匿名留言合并规则。
export function confirmReader(email: string, device: string) {
  const db = getDb();
  const confirmed = db.prepare("SELECT visitorId FROM confirmed_readers WHERE email=?").get(email);
  if (confirmed) {
    const id=String(confirmed.visitorId);
    // 仅接续发起并完成认领的本机匿名留言。其他设备仅凭昵称、邮箱无法合并。
    if (device!==id && !db.prepare("SELECT 1 FROM confirmed_readers WHERE visitorId=?").get(device)) {
      db.prepare("UPDATE comments SET visitorId=? WHERE visitorId=? AND emailSnapshot=? COLLATE NOCASE").run(id,device,email);
      db.prepare("UPDATE share_comments SET visitorId=? WHERE visitorId=? AND email=? COLLATE NOCASE").run(id,device,email);
      db.prepare("UPDATE comment_review SET visitor=?, payload=json_set(payload,'$.visitor',?) WHERE visitor=? AND json_extract(payload,'$.email')=? COLLATE NOCASE").run(id,id,device,email);
      db.prepare("DELETE FROM visitors WHERE id=? AND email=? COLLATE NOCASE AND NOT EXISTS(SELECT 1 FROM comments WHERE visitorId=?) AND NOT EXISTS(SELECT 1 FROM share_comments WHERE visitorId=?)").run(device,email,device,device);
    }
    return { id };
  }
  // 初次绑定必须由申请设备确认，避免他人用受害者邮箱预先建立身份。
  const previous = db.prepare("SELECT nickname FROM visitors WHERE id=? AND email=? COLLATE NOCASE").get(device,email);
  const id = previous || !db.prepare("SELECT id FROM visitors WHERE id=?").get(device) ? device : randomUUID();
  db.prepare("INSERT OR IGNORE INTO visitors(id,nickname,email,updatedAt) VALUES(?,?,?,?)")
    .run(id,previous?.nickname ?? "",email,new Date().toISOString());
  db.prepare("INSERT INTO confirmed_readers VALUES(?,?)").run(email,id);
  return { id };
}

export function likedComments(visitor:string,slug?:string){
  if(!visitor)return [];
  const db=getDb();
  const rows=slug ? db.prepare("SELECT v.commentId FROM article_comment_votes v JOIN comments c ON v.commentId=c.id JOIN articles a ON a.id=c.articleId WHERE v.voter=? AND a.slug=? AND c.deletedAt IS NULL").all(visitor,slug)
    : db.prepare("SELECT v.commentId FROM share_comment_votes v JOIN share_comments c ON v.commentId=c.id JOIN shares s ON s.id=c.shareId WHERE v.voter=? AND c.deletedAt IS NULL AND s.deletedAt IS NULL").all(visitor);
  return rows.map(row=>String(row.commentId));
}
