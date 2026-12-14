/**
 * 媒体数据：素材库（本地上传的图片 / 视频 / 音频）
 */
import fs from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { DATA_DIR, getDb } from "@/lib/server/db";

export const UPLOAD_DIR = path.join(DATA_DIR, "uploads");

export type MediaKind = "image" | "video" | "audio";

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

/** 允许上传的类型与大小上限 */
export const MEDIA_RULES: Record<MediaKind, { mimes: Record<string, string>; maxBytes: number }> = {
  image: {
    mimes: { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "image/gif": "gif" },
    maxBytes: 15 * 1024 * 1024,
  },
  video: {
    mimes: { "video/mp4": "mp4", "video/webm": "webm" },
    maxBytes: 200 * 1024 * 1024,
  },
  audio: {
    mimes: { "audio/mpeg": "mp3", "audio/mp4": "m4a", "audio/ogg": "ogg", "audio/wav": "wav" },
    maxBytes: 40 * 1024 * 1024,
  },
};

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

export function deleteMedia(id: string): boolean {
  const db = getDb();
  const row = db.prepare("SELECT * FROM media WHERE id = ?").get(id) as MediaRow | undefined;
  if (!row) return false;
  db.prepare("DELETE FROM media WHERE id = ?").run(id);
  fs.rmSync(path.join(UPLOAD_DIR, row.filename), { force: true });
  return true;
}
