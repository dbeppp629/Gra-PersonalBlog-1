/**
 * 评论管理 API（博主工作台）
 * GET    /api/comments/manage          全站评论（含所属文章标题）
 * POST   /api/comments/manage          博主回复评论 { articleSlug, parentId, content }
 * DELETE /api/comments/manage?id=xxx   删除评论（内置示例评论写入删除标记）
 */
import { NextResponse } from "next/server";
import {
  deleteCommentById,
  getAllCommentsForStudio,
  getCommentsForArticle,
  getMergedArticleBySlug,
} from "@/lib/server/articles-server";
import { requireStudio } from "@/lib/server/auth";
import { appendUserComment, readCommentEmail } from "@/lib/server/store";
import { sendReplyNotification } from "@/lib/server/mail";
import { generateId } from "@/lib/utils";
import type { Comment } from "@/lib/types";

/** 博主回复使用的昵称 */
const AUTHOR_NICKNAME = "博主";

/** GET：评论管理列表（最新在前） */
export async function GET() {
  const denied = await requireStudio();
  if (denied) return denied;

  return NextResponse.json({ comments: await getAllCommentsForStudio() });
}

/** POST：博主回复某条评论（统一挂到顶层评论下，保持两层结构） */
export async function POST(request: Request) {
  const denied = await requireStudio();
  if (denied) return denied;

  const body = await request.json().catch(() => null);
  const articleSlug =
    typeof body?.articleSlug === "string" ? body.articleSlug.trim() : "";
  const content =
    typeof body?.content === "string" ? body.content.trim().slice(0, 500) : "";
  const targetId =
    typeof body?.parentId === "string" ? body.parentId.trim() : "";

  if (!articleSlug || !content || !targetId) {
    return NextResponse.json(
      { error: "回复内容不能为空" },
      { status: 400 }
    );
  }

  const article = await getMergedArticleBySlug(articleSlug);
  if (!article) {
    return NextResponse.json({ error: "文章不存在" }, { status: 404 });
  }

  const comments = await getCommentsForArticle(articleSlug);
  const target = comments.find((comment) => comment.id === targetId);
  if (!target) {
    return NextResponse.json({ error: "要回复的评论不存在" }, { status: 400 });
  }

  // 回复回复时挂到其顶层父评论下，避免出现第三层嵌套
  const parentId = target.parentId ?? target.id;

  const comment: Comment = {
    id: generateId(),
    articleSlug,
    parentId,
    nickname: AUTHOR_NICKNAME,
    isAuthor: true,
    content,
    createdAt: new Date().toISOString(),
    likes: 0,
  };
  await appendUserComment(comment);

  // 回复通知：被回复的访客评论若留有邮箱，发送邮件提醒
  const targetEmail = await readCommentEmail(target.id);
  if (targetEmail) {
    const origin =
      process.env.SITE_URL?.trim().replace(/\/$/, "") ??
      new URL(request.url).origin;
    await sendReplyNotification({
      to: targetEmail,
      toNickname: target.nickname,
      replierNickname: AUTHOR_NICKNAME,
      isAuthorReply: true,
      articleTitle: article.title,
      articleUrl: `${origin}/articles/${encodeURIComponent(articleSlug)}#comments`,
      replyContent: content,
      originalContent: target.content,
    });
  }

  return NextResponse.json({ ok: true, comment }, { status: 201 });
}

/** DELETE：按 id 删除评论 */
export async function DELETE(request: Request) {
  const denied = await requireStudio();
  if (denied) return denied;

  const id = new URL(request.url).searchParams.get("id")?.trim();
  if (!id) {
    return NextResponse.json({ error: "缺少评论 id" }, { status: 400 });
  }

  const ok = await deleteCommentById(id);
  if (!ok) {
    return NextResponse.json({ error: "评论不存在" }, { status: 404 });
  }
  return NextResponse.json({ ok: true });
}
