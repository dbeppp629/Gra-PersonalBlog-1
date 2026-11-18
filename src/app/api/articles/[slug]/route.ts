/**
 * 单篇文章 API
 * GET /api/articles/[slug]      取合并后的单篇文章（编辑器加载用）
 * PUT /api/articles/[slug]      更新文章（mock 文章会保存为同 slug 的用户版本，即"覆盖"）
 * DELETE /api/articles/[slug]   删除文章（内置 mock 文章写删除标记后从列表隐藏）
 */
import { NextResponse } from "next/server";
import { getMergedArticleBySlug } from "@/lib/server/articles-server";
import { writeUserArticle, deleteArticle } from "@/lib/server/store";
import { requireStudio } from "@/lib/server/auth";
import { sanitizeArticleHtml, stripHtml } from "@/lib/server/html";
import type { Article } from "@/lib/types";

type Ctx = { params: Promise<{ slug: string }> };

export async function GET(_req: Request, { params }: Ctx) {
  const denied = await requireStudio();
  if (denied) return denied;

  const { slug } = await params;
  const article = await getMergedArticleBySlug(slug);
  if (!article) return NextResponse.json({ error: "文章不存在" }, { status: 404 });
  return NextResponse.json({ article });
}

export async function PUT(request: Request, { params }: Ctx) {
  const denied = await requireStudio();
  if (denied) return denied;

  const { slug } = await params;
  const existing = await getMergedArticleBySlug(slug);
  if (!existing) {
    return NextResponse.json({ error: "文章不存在" }, { status: 404 });
  }

  const body = await request.json().catch(() => null);
  if (typeof body?.title !== "string" || typeof body?.content !== "string") {
    return NextResponse.json({ error: "标题和正文不能为空" }, { status: 400 });
  }

  const title = body.title.trim();
  const content = sanitizeArticleHtml(body.content.trim());
  const tags: string[] | undefined = Array.isArray(body?.tags)
    ? body.tags.map((t: unknown) => String(t).trim()).filter(Boolean).slice(0, 6)
    : undefined;

  if (!title || !content) {
    return NextResponse.json({ error: "标题和正文不能为空" }, { status: 400 });
  }

  const plainText = stripHtml(content);
  const updated: Article = {
    ...existing, // 保留浏览量、评分、评论数、发布时间
    title,
    content,
    tags: tags ?? existing.tags,
    excerpt: plainText.slice(0, 120) + (plainText.length > 120 ? "…" : ""),
    readingTime: Math.max(1, Math.ceil(plainText.length / 400)),
    updatedAt: new Date().toISOString(),
  };

  await writeUserArticle(updated);
  return NextResponse.json({ ok: true, slug });
}

/** DELETE：删除文章（同时清理草稿与统计） */
export async function DELETE(_request: Request, { params }: Ctx) {
  const denied = await requireStudio();
  if (denied) return denied;

  const { slug } = await params;
  const existing = await getMergedArticleBySlug(slug);
  if (!existing) {
    return NextResponse.json({ error: "文章不存在" }, { status: 404 });
  }

  await deleteArticle(slug);
  return NextResponse.json({ ok: true });
}
