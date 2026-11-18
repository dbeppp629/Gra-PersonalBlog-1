/**
 * 草稿箱 API
 * GET  /api/drafts          草稿列表（按保存时间倒序）
 * POST /api/drafts          保存/更新草稿 { key, title, content, tags }
 *   - 编辑器防抖自动保存调用
 *   - 兼容 sendBeacon（Content-Type 可能是 text/plain，统一按文本解析）
 */
import { NextResponse } from "next/server";
import { readDrafts, writeDraft } from "@/lib/server/store";
import { requireStudio } from "@/lib/server/auth";

export async function GET() {
  const denied = await requireStudio();
  if (denied) return denied;

  const drafts = Object.values(await readDrafts()).sort((a, b) => b.savedAt - a.savedAt);
  return NextResponse.json({ drafts });
}

export async function POST(request: Request) {
  const denied = await requireStudio();
  if (denied) return denied;

  // sendBeacon 以 text/plain 发送，统一先取文本再解析 JSON
  const raw = await request.text();
  let body: any = null;
  try {
    body = JSON.parse(raw);
  } catch {
    return NextResponse.json({ error: "请求体不是合法 JSON" }, { status: 400 });
  }

  if (
    typeof body?.key !== "string" ||
    typeof body?.title !== "string" ||
    typeof body?.content !== "string"
  ) {
    return NextResponse.json({ error: "草稿参数不合法" }, { status: 400 });
  }

  const key = body.key.trim();
  if (!key) {
    return NextResponse.json({ error: "缺少草稿键 key" }, { status: 400 });
  }

  const title = body.title;
  const content = body.content;
  // 空标题 + 空正文不存草稿（beforeunload 等场景可能发来空内容）
  if (!title.trim() && !content.replace(/<[^>]*>/g, "").trim()) {
    return NextResponse.json({ ok: true, skipped: true });
  }

  await writeDraft({
    key,
    title,
    content,
    tags: Array.isArray(body?.tags)
      ? body.tags.map((t: unknown) => String(t).trim()).filter(Boolean).slice(0, 6)
      : [],
    savedAt: Date.now(),
  });
  return NextResponse.json({ ok: true });
}
