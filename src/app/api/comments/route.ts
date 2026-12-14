/**
 * 评论 API
 * GET  /api/comments?slug=xxx   取某篇文章的全部评论（内置示例 + 访客提交）
 * POST /api/comments            访客发表评论 { articleSlug, nickname, email, content }
 */
import { NextResponse } from "next/server";
import {
  appendUserComment,
  readCommentEmail,
  upsertVisitor,
} from "@/lib/server/store";
import {
  getCommentsForArticle,
  getMergedArticleBySlug,
} from "@/lib/server/articles-server";
import { isStudioAuthenticated } from "@/lib/server/auth";
import { sendReplyNotification } from "@/lib/server/mail";
import { checkComment } from "@/lib/server/spam-guard";
import { getClientIp } from "@/lib/server/request-ip";
import { generateId, isValidEmail } from "@/lib/utils";
import type { Comment } from "@/lib/types";

/** 匿名访客标识 Cookie（长期保留，换昵称也能识别为同一访客） */
const VISITOR_COOKIE = "moon_visitor";

/** 从请求 Cookie 中读取匿名访客 ID */
function readVisitorCookie(request: Request): string | null {
  const header = request.headers.get("cookie");
  if (!header) return null;
  for (const part of header.split(";")) {
    const [key, ...rest] = part.trim().split("=");
    if (key === VISITOR_COOKIE) return decodeURIComponent(rest.join("="));
  }
  return null;
}

/** GET：按 slug 取评论列表（最新在前） */
export async function GET(request: Request) {
  const slug = new URL(request.url).searchParams.get("slug");
  if (!slug) {
    return NextResponse.json({ error: "缺少文章 slug" }, { status: 400 });
  }
  return NextResponse.json({ comments: await getCommentsForArticle(slug) });
}

/** POST：发表评论（任何访客都可评论，无需登录） */
export async function POST(request: Request) {
  const body = await request.json().catch(() => null);
  if (
    typeof body?.articleSlug !== "string" ||
    typeof body?.nickname !== "string" ||
    typeof body?.content !== "string"
  ) {
    return NextResponse.json(
      { error: "昵称和评论内容不能为空" },
      { status: 400 }
    );
  }

  const articleSlug = body.articleSlug.trim();
  // 博主已登录时强制使用博主昵称，并标记为作者评论（访客无法伪造标识）
  const isAuthor = await isStudioAuthenticated();
  const nickname = isAuthor ? "博主" : body.nickname.trim().slice(0, 20);
  const content = body.content.trim().slice(0, 500);
  const email =
    !isAuthor && typeof body?.email === "string"
      ? body.email.trim().slice(0, 254)
      : "";
  const parentId =
    typeof body?.parentId === "string" ? body.parentId.trim() : "";
  const quote =
    typeof body?.quote === "string" ? body.quote.trim().slice(0, 200) : "";
  const rawAnchor =
    typeof body?.anchorId === "string" ? body.anchorId.trim().slice(0, 50) : "";
  // 锚点只允许安全的标识符，避免前端查询选择器异常
  const anchorId = /^[a-zA-Z0-9_-]+$/.test(rawAnchor) ? rawAnchor : "";
  if (!articleSlug || !nickname || !content) {
    return NextResponse.json(
      { error: "昵称和评论内容不能为空" },
      { status: 400 }
    );
  }
  // 普通访客必须填写有效邮箱，用于接收回复通知（博主本人除外）
  if (!isAuthor && !isValidEmail(email)) {
    return NextResponse.json(
      { error: "请填写有效的邮箱，用于接收回复通知" },
      { status: 400 }
    );
  }

  const article = await getMergedArticleBySlug(articleSlug);
  if (!article) {
    return NextResponse.json({ error: "文章不存在" }, { status: 404 });
  }

  // 回复的父评论必须存在且属于同一篇文章
  let parentComment: Comment | undefined;
  if (parentId) {
    const comments = await getCommentsForArticle(articleSlug);
    parentComment = comments.find((comment) => comment.id === parentId);
    if (!parentComment) {
      return NextResponse.json(
        { error: "要回复的评论不存在" },
        { status: 400 }
      );
    }
  }

  // 垃圾评论防护（博主本人不受限）
  const existingVisitorId = readVisitorCookie(request);
  const visitorId = existingVisitorId ?? generateId();
  if (!isAuthor) {
    const verdict = checkComment({
      ip: getClientIp(request),
      visitorId,
      nickname,
      content,
      honeypot: body?.website,
      renderedAt: body?.renderedAt,
    });
    if (!verdict.ok) {
      return NextResponse.json({ error: verdict.error }, { status: 429 });
    }
  }

  const comment: Comment = {
    id: generateId(),
    articleSlug,
    ...(parentId ? { parentId } : {}),
    ...(quote ? { quote } : {}),
    ...(anchorId ? { anchorId } : {}),
    nickname,
    ...(isAuthor ? { isAuthor: true } : {}),
    content,
    createdAt: new Date().toISOString(),
    likes: 0,
  };

  // 匿名访客标识已在上方解析

  await appendUserComment(comment, visitorId, email);
  // 记住该访客最近使用的昵称与邮箱（博主评论不参与访客信息记忆）
  if (!isAuthor) await upsertVisitor(visitorId, nickname, email);

  // 回复通知：给被回复评论的作者发邮件（自己回复自己不通知）
  if (parentComment) {
    const targetEmail = await readCommentEmail(parentComment.id);
    if (targetEmail && targetEmail.toLowerCase() !== email.toLowerCase()) {
      const origin =
        process.env.SITE_URL?.trim().replace(/\/$/, "") ??
        new URL(request.url).origin;
      await sendReplyNotification({
        to: targetEmail,
        toNickname: parentComment.nickname,
        replierNickname: nickname,
        isAuthorReply: Boolean(isAuthor),
        articleTitle: article.title,
        articleUrl: `${origin}/articles/${encodeURIComponent(articleSlug)}#comments`,
        replyContent: content,
        originalContent: parentComment.content,
      });
    }
  }

  const response = NextResponse.json({ ok: true, comment });
  if (!existingVisitorId) {
    response.cookies.set(VISITOR_COOKIE, visitorId, {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: 60 * 60 * 24 * 365,
    });
  }
  return response;
}
