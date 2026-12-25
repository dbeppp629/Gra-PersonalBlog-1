import { session, tooFast } from "@/lib/server/guest";
/**
 * 评论点赞 API
 * POST /api/comments/like   { id, delta? }，delta 默认 +1；传 -1 即取消点赞
 */
import { NextRequest, NextResponse } from "next/server";
import { setCommentLike } from "@/lib/server/store";

export async function POST(request: NextRequest) {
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

  const guest = session(request);
  const voter = guest.id;
  if (tooFast(request, guest.id)) return NextResponse.json({error:"操作过快"},{status:429});
  const likes = setCommentLike(id, typeof body.shareId === "string" ? body.shareId : undefined, voter, delta > 0);
  if (likes === null) {
    return NextResponse.json({ error: "评论不存在" }, { status: 404 });
  }

  const response = NextResponse.json({ ok: true, id, likes, delta });
  return guest.attach(response);
}
