import {rules} from "./interaction";
import { getDb } from "./db";
import { appendShareComment, appendUserComment, readCommentEmail, transaction } from "./store";
import { shareReplyTarget, findShare } from "./shares";
import { sendReplyNotification } from "./mail";
import type { Comment } from "@/lib/types";

export type Submission = { comment:Comment; shareId:string; visitor:string; email:string; notify:boolean };

export async function publishComment({comment:c,shareId,visitor,email,notify}:Submission, origin:string) {
  const db = getDb();
  const share = shareId ? findShare(shareId) : null;
  const article = !shareId && db.prepare("SELECT title FROM articles WHERE slug=? AND deletedAt IS NULL AND publishedAt<=?")
    .get(c.articleSlug,new Date().toISOString());
  if (!share && !article) throw Error("原内容已移除");
  const parent = c.parentId && (shareId ? shareReplyTarget(shareId,c.parentId) :
    db.prepare("SELECT nicknameSnapshot nickname,content FROM comments WHERE id=? AND deletedAt IS NULL").get(c.parentId));
  if (c.parentId && !parent) throw Error("原评论已移除");
  if (shareId) appendShareComment(shareId,c,visitor,email);
  else await appendUserComment(c,visitor,email);
  db.prepare("INSERT INTO comment_options(id,notify) VALUES(?,?)").run(c.id,Number(notify));
  if (!parent || !c.parentId) return;
  const target = shareId ? shareReplyTarget(shareId,c.parentId)?.email : await readCommentEmail(c.parentId);
  if (!target || target.toLowerCase()===email.toLowerCase()) return;
  await sendReplyNotification({
    commentId:c.id, parentId:c.parentId, topic:c.articleSlug,
    to:target, toNickname:String(parent.nickname),replierNickname:c.nickname,isAuthorReply:!!c.isAuthor,
    articleTitle:String(share?.title || share?.text || (article && article.title) || "关于我"),
    articleUrl:origin && origin+(shareId ? "/about?share="+encodeURIComponent(shareId) : "/articles/"+encodeURIComponent(c.articleSlug))+"#comment-"+c.id,
    replyContent:c.content,originalContent:String(parent.content),
  });
}

export function withdraw(id:string,visitor:string,share:boolean) {
  return transaction(()=>{
    const db = getDb();
    const table = share ? "share_comments" : "comments";
    const windowMs=rules().seconds*1000;
    if(!windowMs)return false;
    const cutoff = new Date(Date.now()-windowMs).toISOString();
    if (db.prepare("DELETE FROM comment_review WHERE id=? AND visitor=? AND createdAt>?").run(id,visitor,Date.now()-windowMs).changes) return true;
    const row = db.prepare(`SELECT id FROM ${table} WHERE id=? AND visitorId=? AND isAuthor=0 AND createdAt>? AND deletedAt IS NULL`).get(id,visitor,cutoff);
    if (!row) return false;
    const children = db.prepare(`SELECT 1 FROM ${table} WHERE parentId=?`).get(id);
    if (children) {
      const fields = share ? "nickname='访客',email=NULL" : "nicknameSnapshot='访客',emailSnapshot=NULL,quote=NULL,anchorId=NULL";
      db.prepare(`UPDATE ${table} SET content='此评论已撤回',visitorId=NULL,${fields} WHERE id=?`).run(id);
    } else db.prepare(`DELETE FROM ${table} WHERE id=?`).run(id);
    db.prepare("UPDATE comment_options SET withdrawn=1 WHERE id=?").run(id);
    db.prepare("DELETE FROM mail_queue WHERE json_extract(payload,'$.commentId')=? OR json_extract(payload,'$.parentId')=?").run(id,id);
    return true;
  });
}
