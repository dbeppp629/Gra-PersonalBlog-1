/**
 * 单条草稿 API
 * GET    /api/drafts/[key]   读取一条草稿（编辑器恢复用）
 * DELETE /api/drafts/[key]   删除一条草稿（发布成功或手动删除）
 */
import { NextResponse } from "next/server";
import { readDrafts, deleteDraft } from "@/lib/server/store";
import { requireStudio } from "@/lib/server/auth";

type Ctx = { params: Promise<{ key: string }> };

export async function GET(_req: Request, { params }: Ctx) {
  const denied = await requireStudio();
  if (denied) return denied;

  const { key } = await params;
  const drafts = await readDrafts();
  const draft = drafts[key];
  if (!draft) return NextResponse.json({ draft: null });
  return NextResponse.json({ draft });
}

export async function DELETE(_req: Request, { params }: Ctx) {
  const denied = await requireStudio();
  if (denied) return denied;

  const { key } = await params;
  await deleteDraft(key);
  return NextResponse.json({ ok: true });
}
