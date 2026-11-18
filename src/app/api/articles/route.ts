/**
 * 文章 API
 * GET  /api/articles        合并后的文章列表（用户文章 + mock）
 * POST /api/articles        新建文章 { title, content, tags }
 */
import { NextResponse } from "next/server";
import { getMergedArticles } from "@/lib/server/articles-server";
import { writeUserArticle } from "@/lib/server/store";
import { requireStudio } from "@/lib/server/auth";
import { sanitizeArticleHtml, stripHtml } from "@/lib/server/html";
import type { Article } from "@/lib/types";

/** GET：文章列表（按发布时间倒序） */
export async function GET() {
  const denied = await requireStudio();
  if (denied) return denied;

  const articles = await getMergedArticles();
  return NextResponse.json({ articles });
}

/** POST：新建文章，返回生成的 slug */
export async function POST(request: Request) {
  const denied = await requireStudio();
  if (denied) return denied;

  const body = await request.json().catch(() => null);
  if (typeof body?.title !== "string" || typeof body?.content !== "string") {
    return NextResponse.json({ error: "标题和正文不能为空" }, { status: 400 });
  }

  const title = body.title.trim();
  const content = sanitizeArticleHtml(body.content.trim());
  const tags: string[] = Array.isArray(body?.tags)
    ? body.tags.map((t: unknown) => String(t).trim()).filter(Boolean).slice(0, 6)
    : [];

  if (!title || !content) {
    return NextResponse.json({ error: "标题和正文不能为空" }, { status: 400 });
  }

  // 生成 slug：时间戳 base36 + 随机后缀，足够演示场景防重
  const slug = `post-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
  const plainText = stripHtml(content);

  const article: Article = {
    slug,
    title,
    excerpt: plainText.slice(0, 120) + (plainText.length > 120 ? "…" : ""),
    content,
    tags,
    author: { name: "Moon" },
    publishedAt: new Date().toISOString(),
    readingTime: Math.max(1, Math.ceil(plainText.length / 400)),
    views: 0,
    rating: 0,
    ratingCount: 0,
    commentCount: 0,
  };

  await writeUserArticle(article);
  return NextResponse.json({ ok: true, slug });
}
