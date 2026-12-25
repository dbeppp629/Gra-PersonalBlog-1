import {classifyMessages} from "@/lib/message-links";
import {rules} from "@/lib/server/interaction";
import {commentProfile} from "@/lib/server/readers";
import {mailOrigin} from "@/lib/server/mail";
/**
 * 评论管理 API（博主工作台）
 * GET    /api/comments/manage          全站评论（含所属文章标题）
 * POST   /api/comments/manage          博主回复评论 { articleSlug, parentId, content }
 * DELETE /api/comments/manage?id=xxx   软删除评论及回复
 */
import { NextResponse } from "next/server";
import {
  deleteCommentById,
  getAllCommentsForStudio,
  getMergedArticles,
  unreadMessageIds,
  getCommentsForArticle,
  getMergedArticleBySlug,
} from "@/lib/server/articles-server";
import { getDb } from "@/lib/server/db";
import { requireStudio } from "@/lib/server/auth";
import { publishComment } from "@/lib/server/discussion";
import { findShare, listShares, shareReplyTarget } from "@/lib/server/shares";
import { searchSite } from "@/lib/server/site-search";

import { generateId } from "@/lib/utils";
import type { Comment } from "@/lib/types";

/** 博主回复使用的昵称 */
const AUTHOR_NICKNAME = "博主";

/** GET：评论管理列表（最新在前） */
export async function GET(request: Request) {
  const denied = await requireStudio();
  if (denied) return denied;

  const params=new URL(request.url).searchParams;
  const profileId=params.get("profile");
  if(profileId)return NextResponse.json({profile:commentProfile(profileId)},{headers:{"Cache-Control":"private, no-store"}});
  const query=params.get("q")?.trim().slice(0,100);
  if(query){
    const hits=searchSite(await getMergedArticles(true),listShares(undefined,true),query);
    return NextResponse.json({topics:[
      ...hits.articles.map(a=>({id:a.slug,title:a.title})),
      ...hits.shares.map(s=>({id:"share:"+s.id,title:s.title.slice(0,100)})),
    ]});
  }
  const until=new Date().toISOString();
  const comments = await getAllCommentsForStudio();
  const unreadIds=await unreadMessageIds(comments,until);
  const dismissed=getDb().prepare("SELECT id FROM dismissed_comments").all().map(r=>String(r.id));
  if(params.get("overview")==="1"){
    const {visitors,pending}=classifyMessages(comments,dismissed);
    const held=Number(getDb().prepare("SELECT count(*) n FROM comment_review").get()?.n);
    return NextResponse.json({unread:unreadIds.length,pending:pending.length,held,latest:visitors.slice(0,3)});
  }
  const visitors = Number(getDb().prepare("SELECT count(*) n FROM visitors").get()?.n);
  const reviews=getDb().prepare(`SELECT r.id,json_extract(r.payload,'$.comment.nickname') nickname,
    CASE WHEN nullif(json_extract(r.payload,'$.shareId'),'') IS NOT NULL THEN 'share:'||json_extract(r.payload,'$.shareId') ELSE json_extract(r.payload,'$.comment.articleSlug') END topic,
    CASE WHEN nullif(json_extract(r.payload,'$.shareId'),'') IS NOT NULL THEN 'share' ELSE 'article' END source,
    json_extract(r.payload,'$.comment.content') content, coalesce(a.title,nullif(s.title,''),substr(s.text,1,40),'内容已移除') title
    FROM comment_review r LEFT JOIN articles a ON a.slug=json_extract(r.payload,'$.comment.articleSlug')
    LEFT JOIN shares s ON s.id=json_extract(r.payload,'$.shareId')
    ORDER BY r.createdAt DESC`).all();
  const pins=getDb().prepare("SELECT value FROM app_meta WHERE key LIKE 'interaction.pin.%'").all().map(r=>r.value);
  return NextResponse.json({ pins, comments, unread:unreadIds.length, unreadIds, until, visitors,reviews,dismissed });
}

/** POST：直接回复文章或分享中的指定留言。 */
export async function POST(request: Request) {
  const denied = await requireStudio();
  if (denied) return denied;

  const body = await request.json().catch(() => null);
  const articleSlug =
    typeof body?.articleSlug === "string" ? body.articleSlug.trim() : "";
  const content =
    typeof body?.content === "string" ? body.content.trim() : "";
  const {maxLength} = rules();
  if (content.length > maxLength) return NextResponse.json({ error: "回复不能超过 " + maxLength + " 字" }, { status: 400 });
  const targetId =
    typeof body?.parentId === "string" ? body.parentId.trim() : "";

  if (!articleSlug || !content || !targetId) {
    return NextResponse.json(
      { error: "回复内容不能为空" },
      { status: 400 }
    );
  }

  const shareId = articleSlug.startsWith("share:") ? articleSlug.slice(6) : "";
  const share = shareId ? findShare(shareId) : undefined;
  const article = shareId ? undefined : await getMergedArticleBySlug(articleSlug);
  if (!article && !share) {
    return NextResponse.json({ error: "文章不存在" }, { status: 404 });
  }

  const shareTarget = shareId ? shareReplyTarget(shareId, targetId) : undefined;
  const target = shareId ? shareTarget : (await getCommentsForArticle(articleSlug)).find(c => c.id === targetId);
  if (!target) {
    return NextResponse.json({ error: "要回复的评论不存在" }, { status: 400 });
  }

  const comment: Comment = {
    id: generateId(),
    articleSlug,
    parentId: targetId,
    nickname: AUTHOR_NICKNAME,
    isAuthor: true,
    content,
    createdAt: new Date().toISOString(),
    likes: 0,
  };
  await publishComment({comment,shareId,email:"",visitor:"",notify:false},mailOrigin());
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

export async function PATCH(request:Request){
  const denied=await requireStudio();
  if(denied)return denied;
  const body=await request.json().catch(()=>null);
  if(typeof body?.id!=="string" || !["approve","reject","block","dismiss","reopen","pin","unpin"].includes(body.action))return new Response(null,{status:400});
  const db=getDb();
  if(body.action==="pin"||body.action==="unpin"){
    const target=db.prepare(`SELECT a.slug topic FROM comments c JOIN articles a ON a.id=c.articleId
      WHERE c.id=? AND c.deletedAt IS NULL AND a.deletedAt IS NULL AND c.parentId IS NULL
      UNION ALL SELECT 'share:'||shareId FROM share_comments WHERE id=? AND deletedAt IS NULL AND parentId IS NULL`).get(body.id,body.id);
    if(!target)return new Response(null,{status:404});
    const key="interaction.pin."+target.topic;
    if(body.action==="pin")db.prepare("INSERT OR REPLACE INTO app_meta VALUES(?,?)").run(key,body.id);
    else db.prepare("DELETE FROM app_meta WHERE key=? AND value=?").run(key,body.id);
    return new Response(null,{status:204});
  }
  if(body.action==="dismiss" || body.action==="reopen"){
    if(body.action==="reopen")db.prepare("DELETE FROM dismissed_comments WHERE id=?").run(body.id);
    else db.prepare("INSERT OR IGNORE INTO dismissed_comments SELECT id FROM comments WHERE id=? UNION SELECT id FROM share_comments WHERE id=?").run(body.id,body.id);
    return new Response(null,{status:204});
  }
  const row=db.prepare("SELECT * FROM comment_review WHERE id=?").get(body.id);
  if(!row)return new Response(null,{status:404});
  if(body.action==="approve"){
    const submission=JSON.parse(String(row.payload));
    if(db.prepare("SELECT 1 FROM confirmed_readers WHERE visitorId=? AND email<>?").get(row.visitor,submission.email))return new Response(null,{status:409});
    try {await publishComment(submission,mailOrigin())}
    catch{return new Response(null,{status:409})}
  }
  if(body.action==="block")db.prepare("INSERT OR REPLACE INTO reader_blocks VALUES(?,?)").run(row.visitor,Date.now()+86400000);
  db.prepare("DELETE FROM comment_review WHERE id=?").run(body.id);
  return new Response(null,{status:204});
}
