/**
 * 文章表情 API
 * GET  /api/emojis?slug=xxx   返回该表情累计 { emoji → count }
 * POST /api/emojis            { slug, emoji, delta? } 原子 +/-1；不传 delta 默认 +1
 *                             返回更新后的全量 map
 */
import { NextResponse } from "next/server";
import {
  VALID_EMOJIS,
  decrementArticleEmoji,
  incrementArticleEmoji,
  readArticleEmojis,
} from "@/lib/server/store";
import { getMergedArticleBySlug } from "@/lib/server/articles-server";

export async function GET(request: Request) {
  const url = new URL(request.url);
  const slug = url.searchParams.get("slug")?.trim();
  if (!slug) return NextResponse.json({ error: "缺少 slug" }, { status: 400 });

  const stats = await readArticleEmojis(slug);
  const full: Record<string, number> = {};
  for (const e of VALID_EMOJIS) full[e] = stats[e] ?? 0;
  return NextResponse.json({ slug, emojis: full });
}

export async function POST(request: Request) {
  const body = await request.json().catch(() => null);
  const slug = typeof body?.slug === "string" ? body.slug.trim() : "";
  const emoji = typeof body?.emoji === "string" ? body.emoji : "";
  const rawDelta = typeof body?.delta === "number" ? body.delta : +1;
  const delta = rawDelta > 0 ? +1 : -1;

  if (!slug) return NextResponse.json({ error: "slug 不能为空" }, { status: 400 });
  if (!VALID_EMOJIS.includes(emoji)) {
    return NextResponse.json({ error: "非法表情" }, { status: 400 });
  }

  // 文章必须存在
  const article = await getMergedArticleBySlug(slug);
  if (!article) return NextResponse.json({ error: "文章不存在" }, { status: 404 });

  let newCount: number | null;
  if (delta > 0) {
    newCount = await incrementArticleEmoji(slug, emoji);
  } else {
    newCount = await decrementArticleEmoji(slug, emoji);
  }

  if (newCount === null) {
    return NextResponse.json({ error: "表情保存失败" }, { status: 500 });
  }

  const stats = await readArticleEmojis(slug);
  const full: Record<string, number> = {};
  for (const e of VALID_EMOJIS) full[e] = stats[e] ?? 0;

  return NextResponse.json({ ok: true, emoji, delta, count: newCount, emojis: full });
}
