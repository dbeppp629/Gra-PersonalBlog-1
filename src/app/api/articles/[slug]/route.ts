/**
 * 单篇文章 API
 * GET /api/articles/[slug]      取合并后的单篇文章（编辑器加载用）
 * PUT /api/articles/[slug]      更新文章
 * DELETE /api/articles/[slug]   软删除文章
 */
import { NextResponse } from "next/server";
import {
  getMergedArticleBySlug,
  isScheduled,
  parsePublishAt,
} from "@/lib/server/articles-server";
import { writeUserArticle, deleteArticle } from "@/lib/server/store";
import { requireStudio } from "@/lib/server/auth";
import { hasArticleBody, sanitizeArticleHtml, stripHtml, makeExcerpt } from "@/lib/server/html";
import type { Article } from "@/lib/types";
import { parseCover } from "@/lib/media-links";

type Ctx = { params: Promise<{ slug: string }> };

export async function GET(_req: Request, { params }: Ctx) {
  const denied = await requireStudio();
  if (denied) return denied;

  const { slug } = await params;
  const article = await getMergedArticleBySlug(slug, true);
  if (!article) return NextResponse.json({ error: "文章不存在" }, { status: 404 });
  return NextResponse.json({ article, scheduled:isScheduled(article) });
}

export async function PUT(request: Request, { params }: Ctx) {
  const denied = await requireStudio();
  if (denied) return denied;

  const { slug } = await params;
  const existing = await getMergedArticleBySlug(slug, true);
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

  if (!title || !hasArticleBody(content)) {
    return NextResponse.json({ error: "标题和正文不能为空" }, { status: 400 });
  }

  const plainText = stripHtml(content);
  // 定时时间：选择了将来时间则（重新）定时；原本是定时文章且被清空则立即发布
  const scheduledAt = parsePublishAt(body?.publishAt);
  if (body?.publishAt != null && !scheduledAt) {
    return NextResponse.json({ error: "请选择晚于当前时间的发布时间" }, { status: 400 });
  }
  const publishedAt = scheduledAt
    ? scheduledAt.toISOString()
    : isScheduled(existing) && body?.publishAt === null
      ? new Date().toISOString()
      : existing.publishedAt;
  const updated: Article = {
    ...existing, // 保留浏览量、评分、评论数
    publishedAt,
    title,
    content,
    tags: tags ?? existing.tags,
    // 传了 coverImage 字段（含空串）才改动封面
    coverImage:
      typeof body?.coverImage === "string" ? parseCover(body.coverImage) : existing.coverImage,
    excerpt: makeExcerpt(content),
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
  const existing = await getMergedArticleBySlug(slug, true);
  if (!existing) {
    return NextResponse.json({ error: "文章不存在" }, { status: 404 });
  }

  await deleteArticle(slug);
  return NextResponse.json({ ok: true });
}
