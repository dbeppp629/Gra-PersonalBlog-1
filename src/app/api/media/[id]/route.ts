/**
 * 单个素材
 * PATCH  /api/media/[id]   修改说明 / 是否入相册
 * DELETE /api/media/[id]   删除素材及文件
 */
import { NextResponse } from "next/server";
import { requireStudio } from "@/lib/server/auth";
import { deleteMedia, updateMedia } from "@/lib/server/media";

type Ctx = { params: Promise<{ id: string }> };

export async function PATCH(request: Request, { params }: Ctx) {
  const denied = await requireStudio();
  if (denied) return denied;
  const { id } = await params;
  const body = (await request.json().catch(() => null)) as
    | { caption?: unknown; inGallery?: unknown }
    | null;
  if (!body) return NextResponse.json({ error: "参数错误" }, { status: 400 });
  const ok = updateMedia(id, {
    caption: typeof body.caption === "string" ? body.caption.trim().slice(0, 200) : undefined,
    inGallery: typeof body.inGallery === "boolean" ? body.inGallery : undefined,
  });
  return ok ? NextResponse.json({ ok: true }) : NextResponse.json({ error: "素材不存在" }, { status: 404 });
}

export async function DELETE(_req: Request, { params }: Ctx) {
  const denied = await requireStudio();
  if (denied) return denied;
  const { id } = await params;
  const removed = deleteMedia(id);
  if (typeof removed === "object") return NextResponse.json({
    error: "素材仍被文章、草稿或分享引用，请先替换引用（包括回收站中的内容）",
    references: removed.references,
  }, { status: 409 });
  return removed
    ? NextResponse.json({ ok: true })
    : NextResponse.json({ error: "素材不存在" }, { status: 404 });
}
