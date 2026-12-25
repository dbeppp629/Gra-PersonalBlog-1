/**
 * “关于我”分享：一句话 + 一张图 / 一个视频 / 一首歌 / 一个链接
 */
import { randomUUID } from "node:crypto";
import { transaction } from "./store";
import { getDb } from "@/lib/server/db";
import type { Comment } from "@/lib/types";

import type { ShareKind } from "../share-kinds";
export { SHARE_KINDS, type ShareKind } from "../share-kinds";

export type ShareAttributes = {
  pinned?: boolean;
  category?: string;
  status?: string;
  score?: number;
  year?: string;
  hours?: number;
  platform?: string;
  spoiler?: boolean;
  cover?: string;
};

export interface Share {
  attributes?: ShareAttributes;
  id: string;
  kind: ShareKind;
  shelfOnly?: number;
  detail?: string;
  gallery?: string[];
  /** 一句话 */
  text: string;
  /** image/video：本站媒体地址；embed：嵌入地址；music：网易云歌曲 ID 或酷狗分享链接；link：外链 */
  url: string;
  /** music：歌名 · 歌手；link：链接标题 */
  title: string;
  createdAt: string;
}

export type ShareStats = { likes: number; liked: boolean; comments: number };

export type HotShare = Pick<Share, "id" | "title" | "text" | "kind"> & { likes: number; comments: number };

export function getShareOverview(all=false) {
  const db = getDb();
  const total = Number(db.prepare("SELECT count(*) n FROM shares WHERE deletedAt IS NULL AND createdAt<=?").get(new Date().toISOString())?.n);
  const hot = db.prepare(`
    WITH ranked AS (
      SELECT s.id,s.kind,s.title,s.text,s.createdAt,
        (SELECT count(*) FROM share_likes WHERE shareId=s.id) likes,
        (SELECT count(*) FROM share_comments WHERE shareId=s.id AND deletedAt IS NULL AND isAuthor=0) comments
      FROM shares s WHERE s.deletedAt IS NULL AND s.createdAt<=strftime('%Y-%m-%dT%H:%M:%fZ','now')
    )
    SELECT id,kind,title,text,likes,comments FROM ranked
    WHERE ? OR likes+comments>0 ORDER BY createdAt DESC,id LIMIT ?
  `).all(Number(all),all?-1:5) as unknown as HotShare[];
  return { total, hot };
}

export function shareStats(visitorId: string): Record<string, ShareStats> {
  const rows = getDb().prepare(`SELECT s.id,
    (SELECT count(*) FROM share_likes WHERE shareId=s.id) AS likes,
    EXISTS(SELECT 1 FROM share_likes WHERE shareId=s.id AND visitorId=?) AS liked,
    (SELECT count(*) FROM share_comments WHERE shareId=s.id AND deletedAt IS NULL) AS comments FROM shares s WHERE s.deletedAt IS NULL AND s.createdAt<=strftime('%Y-%m-%dT%H:%M:%fZ','now')`).all(visitorId);
  return Object.fromEntries(rows.map(row => [String(row.id), {
    likes: Number(row.likes), liked: !!row.liked, comments: Number(row.comments),
  }]));
}

export function setShareLike(id: string, visitorId: string, liked: boolean) {
  const db = getDb();
  if (liked) db.prepare("INSERT OR IGNORE INTO share_likes(shareId,visitorId) VALUES (?,?)").run(id, visitorId);
  else db.prepare("DELETE FROM share_likes WHERE shareId=? AND visitorId=?").run(id, visitorId);
  return Number(db.prepare("SELECT count(*) AS n FROM share_likes WHERE shareId=?").get(id)!.n);
}

function parseShare(row:unknown):Share{
  const data=row as Omit<Share,"gallery"|"attributes">&{gallery:string;attributes:string};
  return {...data,attributes:JSON.parse(data.attributes),gallery:JSON.parse(data.gallery)};
}

export function findShare(id: string, manage = false) {
  const row=getDb().prepare("SELECT id,kind,title,text,url,createdAt,shelfOnly,detail,gallery,attributes FROM shares WHERE id=? AND deletedAt IS NULL AND (? OR createdAt<=?)")
    .get(id, Number(manage), new Date().toISOString());
  return row?parseShare(row):undefined;
}

export function shareComments(id: string): Comment[] {
  if (!findShare(id)) return [];
  return getDb().prepare(`SELECT id, parentId, nickname, content, createdAt, isAuthor, likes
    FROM share_comments WHERE shareId=? AND deletedAt IS NULL ORDER BY createdAt DESC`).all(id).map(row => ({
      id: String(row.id), articleSlug: "share:" + id, nickname: String(row.nickname),
      parentId: row.parentId ? String(row.parentId) : undefined,
      content: String(row.content), createdAt: String(row.createdAt),
      isAuthor: !!row.isAuthor, likes: Number(row.likes),
    }));
}

export function shareReplyTarget(shareId: string, id: string) {
  return getDb().prepare("SELECT nickname,email,content FROM share_comments WHERE shareId=? AND id=? AND deletedAt IS NULL")
    .get(shareId, id) as { nickname: string; email: string | null; content: string } | undefined;
}

export function listShares(kind?: ShareKind, manage = false): Share[] {
  const rows = getDb().prepare(
    "SELECT * FROM shares WHERE deletedAt IS NULL AND (? OR createdAt<=?) AND (? IS NULL OR kind=?) ORDER BY createdAt DESC,id"
  ).all(Number(manage),new Date().toISOString(),kind??null,kind??null);
  return rows.map(parseShare);
}

export function addShare(input: Omit<Share, "id" | "createdAt">, publishAt?: string): Share {
  const share: Share = { ...input, id: randomUUID(), createdAt: publishAt ?? new Date().toISOString() };
  getDb()
    .prepare("INSERT INTO shares (id, kind, text, url, title, createdAt,shelfOnly,detail,gallery,attributes) VALUES (?, ?, ?, ?, ?, ?,?,?,?,?)")
    .run(share.id, share.kind, share.text, share.url, share.title, share.createdAt,share.shelfOnly??0,share.detail??"",JSON.stringify(share.gallery??[]),JSON.stringify(share.attributes??{}));
  return share;
}

export function updateShare(id: string, input: Omit<Share, "id" | "createdAt">, publishAt?: string) {
  const row=getDb().prepare(`UPDATE shares SET kind=?,text=?,url=?,title=?,shelfOnly=?,detail=?,gallery=?,attributes=?,createdAt=COALESCE(?,createdAt)
    WHERE id=? AND deletedAt IS NULL RETURNING id,kind,title,text,url,createdAt,shelfOnly,detail,gallery,attributes`)
    .get(input.kind,input.text,input.url,input.title,input.shelfOnly??0,input.detail??"",JSON.stringify(input.gallery??[]),JSON.stringify(input.attributes??{}),publishAt??null,id);
  return row?parseShare(row):undefined;
}

export function deleteShare(id: string): boolean {
  return !!getDb().prepare("UPDATE shares SET deletedAt=? WHERE id=? AND deletedAt IS NULL").run(new Date().toISOString(),id).changes;
}

export function deleteShareComment(id: string) {
  return !!getDb().prepare(`WITH RECURSIVE thread(id) AS (
    SELECT id FROM share_comments WHERE id=? AND deletedAt IS NULL
    UNION SELECT c.id FROM share_comments c JOIN thread t ON c.parentId=t.id WHERE c.deletedAt IS NULL
  ) UPDATE share_comments SET deletedAt=?,deletedBy=? WHERE id IN thread`)
    .run(id,new Date().toISOString(),id).changes;
}

export function changeShareGroup(kind: "music"|"link"|"game", name:string, next:string, ids:string[]) {
  return transaction(()=>{
    const db=getDb();
    const path=kind==="game"?"$.platform":"$.category";
    const rows=db.prepare("SELECT id FROM shares WHERE kind=? AND deletedAt IS NULL AND trim(json_extract(attributes,?))=?")
      .all(kind,path,name);
    const expected=new Set(ids);
    if(!rows.length || rows.length!==ids.length || rows.some(row=>!expected.has(String(row.id)))) return false;
    const update=db.prepare("UPDATE shares SET attributes=json_set(attributes,?,?) WHERE id=?");
    for(const id of ids) update.run(path,next,id);
    return true;
  });
}
