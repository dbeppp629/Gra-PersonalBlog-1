/**
 * 标签 API
 * DELETE /api/tags?name=xxx   从所有文章中移除该标签，返回受影响的文章数
 */
import { NextResponse } from "next/server";
import { removeArticleTag } from "@/lib/server/store";
import { requireStudio } from "@/lib/server/auth";

export async function DELETE(request: Request) {
  const denied = await requireStudio();
  if (denied) return denied;

  const name = new URL(request.url).searchParams.get("name")?.trim();
  if (!name) return NextResponse.json({ error: "标签不能为空" }, { status: 400 });

  const affected = removeArticleTag(name);
  return NextResponse.json({ ok: true, affected });
}
