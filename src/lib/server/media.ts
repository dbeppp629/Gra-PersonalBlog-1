/**
 * 媒体数据：素材库（本地上传的图片 / 视频 / 音频）
 */
import fs from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { DATA_DIR, getDb } from "@/lib/server/db";

export const UPLOAD_DIR = path.join(DATA_DIR, "uploads");

import { MEDIA_RULES, type MediaKind } from "../media-rules";
export { MEDIA_RULES, type MediaKind };

export interface MediaItem {
  id: string;
  kind: MediaKind;
  filename: string;
  originalName: string;
  mime: string;
  size: number;
  caption: string;
  inGallery: boolean;
  createdAt: string;
  url: string;
}

interface MediaRow {
  id: string;
  kind: MediaKind;
  filename: string;
  originalName: string;
  mime: string;
  size: number;
  caption: string;
  inGallery: number;
  createdAt: string;
}

export const mediaUrl = (filename: string) => `/api/media/file/${filename}`;

function toMedia(row: MediaRow): MediaItem {
  return { ...row, inGallery: row.inGallery === 1, url: mediaUrl(row.filename) };
}

export function listMedia(kind?: MediaKind, galleryOnly = false): MediaItem[] {
  const clauses: string[] = [];
  const params: string[] = [];
  if (kind) {
    clauses.push("kind = ?");
    params.push(kind);
  }
  if (galleryOnly) clauses.push("inGallery = 1");
  const where = clauses.length ? `WHERE ${clauses.join(" AND ")}` : "";
  const rows = getDb()
    .prepare(`SELECT * FROM media ${where} ORDER BY createdAt DESC`)
    .all(...params) as unknown as MediaRow[];
  return rows.map(toMedia);
}

export function getMediaByFilename(filename: string): MediaItem | undefined {
  const row = getDb().prepare("SELECT * FROM media WHERE filename = ?").get(filename) as
    | MediaRow
    | undefined;
  return row ? toMedia(row) : undefined;
}

export function saveMedia(kind: MediaKind, file: File, bytes: Buffer): MediaItem {
  const ext = MEDIA_RULES[kind].mimes[file.type];
  const id = randomUUID();
  const filename = `${id}.${ext}`;
  fs.mkdirSync(UPLOAD_DIR, { recursive: true });
  fs.writeFileSync(path.join(UPLOAD_DIR, filename), bytes);
  const createdAt = new Date().toISOString();
  const originalName = file.name.slice(0, 120);
  getDb()
    .prepare(
      `INSERT INTO media (id, kind, filename, originalName, mime, size, caption, inGallery, createdAt)
       VALUES (?, ?, ?, ?, ?, ?, '', 0, ?)`
    )
    .run(id, kind, filename, originalName, file.type, bytes.length, createdAt);
  return toMedia({
    id,
    kind,
    filename,
    originalName,
    mime: file.type,
    size: bytes.length,
    caption: "",
    inGallery: 0,
    createdAt,
  });
}

export function updateMedia(id: string, patch: { caption?: string; inGallery?: boolean }): boolean {
  const db = getDb();
  const row = db.prepare("SELECT * FROM media WHERE id = ?").get(id) as MediaRow | undefined;
  if (!row) return false;
  db.prepare("UPDATE media SET caption = ?, inGallery = ? WHERE id = ?").run(
    patch.caption ?? row.caption,
    (patch.inGallery ?? row.inGallery === 1) ? 1 : 0,
    id
  );
  return true;
}

export function hasMedia(url: string, kind: MediaKind) {
  const item = getMediaByFilename(path.basename(url));
  return !!item && item.kind === kind && item.url === url && fs.existsSync(path.join(UPLOAD_DIR, item.filename));
}

export type LibraryItem = MediaItem & {
  references: { kind: string; title: string; deleted: boolean }[];
};

export function listLibrary(): LibraryItem[] {
  const items = listMedia().map((item): LibraryItem => ({ ...item, references: [] }));
  const byFile = new Map(items.map(item => [item.filename, item]));
  // 一次扫描所有引用，包含定时文章、封面和回收站，不向客户端发送正文。
  const sources = getDb().prepare(`
    SELECT '文章' kind,title,deletedAt,content || ' ' || coalesce(coverImage,'') body FROM articles
    UNION ALL SELECT '草稿',title,NULL,content FROM drafts
    UNION ALL SELECT '分享',coalesce(nullif(title,''),text),deletedAt,url || ' ' || gallery || ' ' || attributes FROM shares
  `);
  for (const row of sources.iterate()) {
    const files = String(row.body).matchAll(/\/api\/media\/file\/([\w-]+\.\w+)/g);
    for (const name of new Set(Array.from(files, match => match[1]))) {
      byFile.get(name)?.references.push({
        kind: String(row.kind), title: String(row.title || "未命名"), deleted: !!row.deletedAt,
      });
    }
  }
  return items;
}

export function deleteMedia(id: string) {
  const db = getDb();
  const row = db.prepare("SELECT * FROM media WHERE id = ?").get(id) as MediaRow | undefined;
  if (!row) return false;
  // 连同待恢复的数据一起保护，避免恢复后出现空白图片。
  const url = mediaUrl(row.filename);
  const removed = db.prepare(`DELETE FROM media WHERE id = ?
    AND NOT EXISTS (SELECT 1 FROM articles WHERE instr(content,?) OR instr(coverImage,?))
    AND NOT EXISTS (SELECT 1 FROM drafts WHERE instr(content,?))
    AND NOT EXISTS (SELECT 1 FROM shares WHERE instr(url || ' ' || gallery || ' ' || attributes,?))`).run(id,url,url,url,url);
  if (!removed.changes) {
    const references = db.prepare(`
      SELECT 'article' kind,slug id,title,deletedAt FROM articles WHERE instr(content,?) OR instr(coverImage,?)
      UNION ALL SELECT 'draft',key,title,NULL FROM drafts WHERE instr(content,?)
      UNION ALL SELECT 'share',id,coalesce(nullif(title,''),text),deletedAt FROM shares WHERE instr(url || ' ' || gallery || ' ' || attributes,?)
    `).all(url,url,url,url);
    return { references };
  }
  fs.rmSync(path.join(UPLOAD_DIR, row.filename), { force: true });
  return true;
}
