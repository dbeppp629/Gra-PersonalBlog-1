/**
 * “关于我”分享：一句话 + 一张图 / 一个视频 / 一首歌 / 一个链接
 */
import { randomUUID } from "node:crypto";
import { getDb } from "@/lib/server/db";

export type ShareKind = "image" | "video" | "embed" | "music" | "link";

export interface Share {
  id: string;
  kind: ShareKind;
  /** 一句话 */
  text: string;
  /** image/video：本站媒体地址；embed：嵌入地址；music：网易云歌曲 ID；link：外链 */
  url: string;
  /** music：歌名 · 歌手；link：链接标题 */
  title: string;
  createdAt: string;
}

export const SHARE_KINDS: ShareKind[] = ["image", "video", "embed", "music", "link"];

export function listShares(kind?: ShareKind): Share[] {
  const db = getDb();
  const rows = kind
    ? db.prepare("SELECT * FROM shares WHERE kind = ? ORDER BY createdAt DESC").all(kind)
    : db.prepare("SELECT * FROM shares ORDER BY createdAt DESC").all();
  // node:sqlite 返回的是无原型对象，不能直接传给客户端组件
  return (rows as unknown as Share[]).map((r) => ({ ...r }));
}

export function addShare(input: Omit<Share, "id" | "createdAt">): Share {
  const share: Share = { ...input, id: randomUUID(), createdAt: new Date().toISOString() };
  getDb()
    .prepare("INSERT INTO shares (id, kind, text, url, title, createdAt) VALUES (?, ?, ?, ?, ?, ?)")
    .run(share.id, share.kind, share.text, share.url, share.title, share.createdAt);
  return share;
}

export function deleteShare(id: string): boolean {
  return Number(getDb().prepare("DELETE FROM shares WHERE id = ?").run(id).changes) > 0;
}
