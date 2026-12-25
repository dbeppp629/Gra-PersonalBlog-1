import {mailOrigin} from "@/lib/server/mail";
import {rules,pinnedComment,hasPublishedComment} from "@/lib/server/interaction";
/**
 * 评论 API
 * GET  /api/comments?slug=xxx   取某篇文章的全部评论（内置示例 + 访客提交）
 * POST /api/comments            访客发表评论 { articleSlug, nickname, email, content }
 */
import { NextRequest, NextResponse } from "next/server";
import { session } from "@/lib/server/guest";
import { publishComment, withdraw, type Submission } from "@/lib/server/discussion";
import { getDb } from "@/lib/server/db";
import {
  getCommentsForArticle,
  getMergedArticleBySlug,
} from "@/lib/server/articles-server";
import { isStudioAuthenticated } from "@/lib/server/auth";

import { checkComment } from "@/lib/server/spam-guard";
import { getClientIp } from "@/lib/server/request-ip";
import { isValidEmail } from "@/lib/utils";
import type { Comment } from "@/lib/types";
import { findShare, shareComments, shareReplyTarget } from "@/lib/server/shares";

/** GET：按 slug 取评论列表（最新在前） */
export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const shareId = params.get("shareId");
  if (shareId) return NextResponse.json({ pin:pinnedComment("share:"+shareId), comments: shareComments(shareId) });
  const slug = params.get("slug");
  if (!slug) {
    return NextResponse.json({ error: "缺少文章 slug" }, { status: 400 });
  }
  return NextResponse.json({ pin:pinnedComment(slug), comments: await getCommentsForArticle(slug) });
}

/** POST：访客填写昵称与邮箱后即可发表评论。 */
export async function POST(request: NextRequest) {
  const body = await request.json().catch(() => null);
  const shareId = typeof body?.shareId === "string" ? body.shareId.trim() : "";
  if (
    (!shareId && typeof body?.articleSlug !== "string") ||
    typeof body?.nickname !== "string" ||
    typeof body?.content !== "string"
  ) {
    return NextResponse.json(
      { error: "昵称和评论内容不能为空" },
      { status: 400 }
    );
  }

  const articleSlug = shareId ? "share:" + shareId : body.articleSlug.trim();
  // 博主已登录时强制使用博主昵称，并标记为作者评论（访客无法伪造标识）
  const isAuthor = await isStudioAuthenticated();
  const policy=rules();
  const nickname = isAuthor ? "博主" : body.nickname.trim();
  const content = body.content.trim();
  if (isAuthor && content.length > policy.maxLength)
    return NextResponse.json({ error: "留言不能超过 " + policy.maxLength + " 字" }, { status: 400 });
  const email = !isAuthor && typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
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

  const share = shareId ? findShare(shareId) : undefined;
  const article = shareId ? undefined : await getMergedArticleBySlug(articleSlug);
  if (!article && !share) {
    return NextResponse.json({ error: "文章不存在" }, { status: 404 });
  }

  // 回复的父评论必须存在且属于同一篇文章
  let parentComment: { nickname: string; content: string; email?: string | null } | undefined;
  if (parentId) {
    parentComment = shareId ? shareReplyTarget(shareId, parentId)
      : (await getCommentsForArticle(articleSlug)).find(comment => comment.id === parentId);
    if (!parentComment) {
      return NextResponse.json(
        { error: "要回复的评论不存在" },
        { status: 400 }
      );
    }
  }

  // 垃圾评论防护（博主本人不受限）
  const guest = session(request);
  const db = getDb();
  if (!isAuthor && db.prepare("SELECT 1 FROM confirmed_readers WHERE visitorId=? AND email<>?").get(guest.id,email))
    return NextResponse.json({error:"请先切换访客身份"},{status:409});
  if (!isAuthor && db.prepare("SELECT 1 FROM reader_blocks WHERE visitor=? AND untilTime>?").get(guest.id,Date.now()))
    return NextResponse.json({error:"暂时无法留言"},{status:429});
  let pending = false;
  if (!isAuthor) {
    const verdict = checkComment({
      policy,
      confirmed: !!db.prepare("SELECT 1 FROM confirmed_readers WHERE visitorId=? AND email=?").get(guest.id,email),
      first: policy.moderation === "first" && !hasPublishedComment(guest.id),
      ip: getClientIp(request),
      visitorId: guest.id,
      nickname,
      content,
      honeypot: body?.website,
      renderedAt: body?.renderedAt,
    });
    if (!verdict.ok) {
      return NextResponse.json({ error: verdict.error }, { status: verdict.status ?? 429 });
    }
    pending = !!verdict.pending;
  }

  const comment: Comment = {
    id: crypto.randomUUID(),
    articleSlug,
    ...(parentId ? { parentId } : {}),
    ...(!shareId && quote ? { quote } : {}),
    ...(!shareId && anchorId ? { anchorId } : {}),
    nickname,
    ...(isAuthor ? { isAuthor: true } : {}),
    content,
    createdAt: new Date().toISOString(),
    likes: 0,
  };

  const submission:Submission = { comment, shareId, visitor:guest.id, email, notify:body.notify!==false };
  if (pending) {
    db.prepare("INSERT INTO comment_review VALUES(?,?,?,?)").run(comment.id,guest.id,JSON.stringify(submission),Date.now());
    return guest.attach(NextResponse.json({ pending:true, comment }));
  }
  await publishComment(submission,mailOrigin());
  const response = NextResponse.json({ ok:true,comment });
  return isAuthor ? response : guest.attach(response);
}

export async function DELETE(request:NextRequest) {
  const id = request.nextUrl.searchParams.get("id");
  if (!id || !withdraw(id,session(request).id,request.nextUrl.searchParams.has("share")))
    return NextResponse.json({error:"已超过撤回时间或身份不匹配"},{status:409});
  return NextResponse.json({ok:true});
}
