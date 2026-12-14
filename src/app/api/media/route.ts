/**
 * 素材库 API
 * GET  /api/media?kind=image|video|audio   列表（博主）
 * POST /api/media                          上传（multipart: file）
 */
import { NextResponse } from "next/server";
import { requireStudio } from "@/lib/server/auth";
import { listMedia, MEDIA_RULES, saveMedia, type MediaKind } from "@/lib/server/media";

export const runtime = "nodejs";

export async function GET(request: Request) {
  const denied = await requireStudio();
  if (denied) return denied;
  const kind = new URL(request.url).searchParams.get("kind");
  const valid = kind === "image" || kind === "video" || kind === "audio" ? (kind as MediaKind) : undefined;
  return NextResponse.json({ items: listMedia(valid) });
}

export async function POST(request: Request) {
  const denied = await requireStudio();
  if (denied) return denied;

  const form = await request.formData().catch(() => null);
  const file = form?.get("file");
  if (!(file instanceof File)) {
    return NextResponse.json({ error: "未收到文件" }, { status: 400 });
  }
  const kind = (Object.keys(MEDIA_RULES) as MediaKind[]).find((k) => file.type in MEDIA_RULES[k].mimes);
  if (!kind) {
    return NextResponse.json(
      { error: "不支持的文件类型，仅支持 JPG/PNG/WebP/GIF、MP4/WebM、MP3/M4A/OGG/WAV" },
      { status: 400 }
    );
  }
  const rule = MEDIA_RULES[kind];
  if (file.size > rule.maxBytes) {
    return NextResponse.json(
      { error: `文件过大，上限 ${Math.round(rule.maxBytes / 1024 / 1024)}MB` },
      { status: 413 }
    );
  }
  const item = saveMedia(kind, file, Buffer.from(await file.arrayBuffer()));
  return NextResponse.json({ item });
}
