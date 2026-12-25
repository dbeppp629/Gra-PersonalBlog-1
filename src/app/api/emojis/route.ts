import { session, tooFast } from "@/lib/server/guest";
import { getDb } from "@/lib/server/db";
import type { NextRequest } from "next/server";
/**
 * 文章表情 API
 * GET  /api/emojis?slug=xxx   返回该表情累计 { emoji → count }
 * POST /api/emojis            { slug, emoji, delta? } 原子 +/-1；不传 delta 默认 +1
 *                             返回更新后的全量 map
 */
import { NextResponse } from "next/server";
import {
  VALID_EMOJIS,
  voteEmoji,
  readArticleEmojis,
} from "@/lib/server/store";
import { getMergedArticleBySlug } from "@/lib/server/articles-server";

export async function GET(request: NextRequest) {
  const url = new URL(request.url);
  const slug = url.searchParams.get("slug")?.trim();
  if (!slug) return NextResponse.json({ error: "缺少 slug" }, { status: 400 });

  const stats = await readArticleEmojis(slug);
  const full: Record<string, number> = {};
  for (const e of VALID_EMOJIS) full[e] = stats[e] ?? 0;
  const guest = session(request);
  const voted = getDb().prepare("SELECT emoji FROM emoji_votes JOIN articles ON articles.id=articleId WHERE slug=? AND voter=?")
    .all(slug,guest.id).map(row=>row.emoji);
  return guest.attach(NextResponse.json({ slug, voted, emojis: full }));
}

export async function POST(request: NextRequest) {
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

  const guest = session(request);
  if (tooFast(request,guest.id)) return NextResponse.json({error:"操作过快"},{status:429});
  if (!voteEmoji(slug, guest.id, emoji, delta > 0)) {
    return NextResponse.json({ error: "表情保存失败" }, { status: 500 });
  }

  const stats = await readArticleEmojis(slug);
  const full: Record<string, number> = {};
  for (const e of VALID_EMOJIS) full[e] = stats[e] ?? 0;

  return guest.attach(NextResponse.json({ ok: true, emoji, delta, count: full[emoji], emojis: full }));
}
