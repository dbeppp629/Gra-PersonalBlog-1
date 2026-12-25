import { session, tooFast } from "@/lib/server/guest";
import { NextRequest, NextResponse } from "next/server";
import { findShare, setShareLike } from "@/lib/server/shares";


export async function PUT(request: NextRequest) {
  const body = await request.json().catch(() => null);
  if (typeof body?.id !== "string" || typeof body.liked !== "boolean") {
    return NextResponse.json({ error: "参数无效" }, { status: 400 });
  }
  if (!findShare(body.id)) return NextResponse.json({ error: "分享不存在" }, { status: 404 });
  const guest = session(request);
  const visitor = guest.id;
  if (tooFast(request, guest.id)) return NextResponse.json({error:"操作过快"},{status:429});
  const likes = setShareLike(body.id, visitor, body.liked);
  const response = NextResponse.json({ likes, liked: body.liked });
  return guest.attach(response);
}
