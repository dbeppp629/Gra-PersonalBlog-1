/**
 * 消息已读 API（博主工作台）
 * POST /api/studio/messages/read
 * 把当前时间记为已读，用于清除顶部消息角标
 */
import { NextResponse } from "next/server";
import { markMessagesRead } from "@/lib/server/articles-server";
import { requireStudio } from "@/lib/server/auth";

export async function POST() {
  const denied = await requireStudio();
  if (denied) return denied;

  await markMessagesRead();
  return NextResponse.json({ ok: true });
}
