/**
 * 消息已读 API（博主工作台）
 * POST /api/studio/messages/read
 * 按已展示的消息快照标记已读
 */
import { NextResponse } from "next/server";
import { markMessagesRead } from "@/lib/server/articles-server";
import { requireStudio } from "@/lib/server/auth";

export async function POST(request:Request) {
  const denied = await requireStudio();
  if (denied) return denied;

  const body=await request.json().catch(()=>null);
  const time=Date.parse(body?.until);
  if(!Number.isFinite(time)||time>Date.now())return new Response(null,{status:400});
  markMessagesRead(new Date(time).toISOString());
  return NextResponse.json({ ok: true });
}
