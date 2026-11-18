/**
 * 评论点赞 API
 * POST /api/comments/like   { id, delta? }，delta 默认 +1；传 -1 即取消点赞
 */
import { NextResponse } from "next/server";
import { likeComment } from "@/lib/server/articles-server";

export async function POST(request: Request) {
  const body = await request.json().catch(() => null);
  if (typeof body?.id !== "string") {
    return NextResponse.json({ error: "评论参数不合法" }, { status: 400 });
  }

  const id = body.id.trim();
  if (!id) {
    return NextResponse.json({ error: "评论参数不合法" }, { status: 400 });
  }

  const rawDelta = typeof body?.delta === "number" ? body.delta : +1;
  const delta = rawDelta > 0 ? +1 : -1; // 只接受 +1 或 -1

  const likes = await likeComment(id, delta);
  if (likes === null) {
    return NextResponse.json({ error: "评论不存在" }, { status: 404 });
  }

  return NextResponse.json({ ok: true, id, likes, delta });
}
