/**
 * 工作台站点简介
 * GET  /api/studio/profile         — 返回 intro + maxLength
 * PUT  /api/studio/profile         — 更新 intro（空内容恢复默认）
 */
import { NextResponse } from "next/server";
import { requireStudio } from "@/lib/server/auth";
import { readAppMeta, writeAppMeta } from "@/lib/server/store";

const META_INTRO_KEY = "site_intro";
const DEFAULT_INTRO =
  "这里是 Moon 的个人博客，分享前端技术、全栈实践和生活随笔。";
const MAX_INTRO_LENGTH = 200;

export async function GET() {
  const denied = await requireStudio();
  if (denied) return denied;

  try {
    const intro = (await readAppMeta(META_INTRO_KEY)) ?? DEFAULT_INTRO;
    return NextResponse.json({ intro, maxLength: MAX_INTRO_LENGTH });
  } catch {
    return NextResponse.json(
      { error: "读取简介失败，请稍后重试" },
      { status: 500 }
    );
  }
}

export async function PUT(request: Request) {
  const denied = await requireStudio();
  if (denied) return denied;

  try {
    const body = await request.json().catch(() => null);
    const raw = typeof body?.intro === "string" ? body.intro.trim() : "";
    const intro = raw.length === 0 ? DEFAULT_INTRO : raw.slice(0, MAX_INTRO_LENGTH);

    await writeAppMeta(META_INTRO_KEY, intro);
    return NextResponse.json({ intro });
  } catch {
    return NextResponse.json(
      { error: "保存失败，请稍后重试" },
      { status: 500 }
    );
  }
}
