import {rules,mailRules} from "./interaction";
import {getDb} from "./db";
import {isValidEmail} from "../utils";
import {nicknameError} from "./spam-guard";
import {transaction,upsertVisitor} from "./store";
import {loadMailConfig} from "./mail";

/** 只在本机的会话上记住资料。即使昵称和邮箱完全相同，也不能据此找回其他会话。 */
export function loginVisitor(visitor: string, nickname: string, email: string) {
  const name = nickname.trim();
  const address = email.trim().toLowerCase();
  const issue = nicknameError(name);
  if (issue) return {error:issue, status:400};
  if (!isValidEmail(address)) return {error:"请输入有效邮箱。", status:400};
  return transaction(() => {
    const db = getDb();
    const current = db.prepare("SELECT email FROM visitors WHERE id=?").get(visitor);
    if (current?.email && String(current.email).toLowerCase() !== address)
      return {error:"请先切换访客身份，再使用其他邮箱登录。", status:409};
    upsertVisitor(visitor, name, address);
    return {ok:true};
  });
}

export async function visitorPreferences(id:string,topic=""){
  const db=getDb();
  const row=id?db.prepare("SELECT email,nickname FROM visitors WHERE id=?").get(id):undefined;
  const confirmed=!!id && !!db.prepare("SELECT 1 FROM confirmed_readers WHERE visitorId=?").get(id);
  const email=String(row?.email??"").toLowerCase();
  const muted=confirmed && !!email && !!db.prepare("SELECT 1 FROM notification_mutes WHERE email=? AND topic IN (?, '*')").get(email,topic);
  const mail=!!await loadMailConfig();
  const policy=rules(), notifications=mailRules();
  return {confirmed,mail,muted,sort:policy.sort,replyLimit:policy.replyLimit,foldLines:policy.foldLines,
    maxLength:policy.maxLength,claimHint:policy.claimHint,seconds:policy.seconds,verifiedOnly:!policy.unverified,notifications:notifications.author||notifications.guest};
}

export function visitorHistory(id:string){
  const db=getDb();
  const user=db.prepare("SELECT nickname,email FROM visitors WHERE id=?").get(id);
  const email=String(user?.email??"").toLowerCase();
  const comments=db.prepare(`
    WITH published AS (
      SELECT c.id,c.visitorId,c.parentId,c.nicknameSnapshot nickname,c.content,c.createdAt,a.title,a.slug topic
      FROM comments c JOIN articles a ON c.articleId=a.id
      WHERE c.deletedAt IS NULL AND a.deletedAt IS NULL AND a.publishedAt<=?
      UNION ALL
      SELECT c.id,c.visitorId,c.parentId,c.nickname,c.content,c.createdAt,
        coalesce(nullif(s.title,''),substr(s.text,1,48)), 'share:'||s.id
      FROM share_comments c JOIN shares s ON c.shareId=s.id
      WHERE c.deletedAt IS NULL AND s.deletedAt IS NULL AND s.createdAt<=?
    ), mine AS (SELECT * FROM published WHERE visitorId=?)
    SELECT p.id,p.topic,p.content,p.createdAt,p.title,p.nickname,0 reply,coalesce(o.notify,1) notify
    FROM mine p LEFT JOIN comment_options o ON o.id=p.id
    UNION ALL
    SELECT p.id,p.topic,p.content,p.createdAt,p.title,p.nickname,1,0 FROM published p JOIN mine m
      ON p.parentId=m.id AND p.topic=m.topic WHERE p.visitorId IS NOT ?
    ORDER BY createdAt DESC LIMIT 150
  `).all(new Date().toISOString(),new Date().toISOString(),id,id);
  const entries=comments.map(r=>({
    id:String(r.id),topic:String(r.topic),content:String(r.content),title:String(r.title),createdAt:String(r.createdAt),
    nickname:String(r.nickname),reply:!!r.reply,notify:!!r.notify
  }));
  const pending=db.prepare("SELECT id,createdAt,json_extract(payload,'$.comment.content') content FROM comment_review WHERE visitor=? ORDER BY createdAt DESC").all(id)
    .map(r=>({id:String(r.id),content:String(r.content),createdAt:new Date(Number(r.createdAt)).toISOString()}));
  const confirmed=!!db.prepare("SELECT 1 FROM confirmed_readers WHERE visitorId=?").get(id);
  const mutes=confirmed?db.prepare("SELECT topic FROM notification_mutes WHERE email=?").all(email).map(r=>String(r.topic)):[];
  return {nickname:String(user?.nickname??""),email,entries,pending,mutes};
}

export function setVisitorPreference(visitor:string,change:{id?:unknown;topic?:unknown;notify?:unknown}){
  const db=getDb();
  if(!visitor||typeof change.notify!=="boolean")return false;
  if(typeof change.id==="string"){
    const own=db.prepare("SELECT 1 FROM comments WHERE id=? AND visitorId=? AND deletedAt IS NULL UNION SELECT 1 FROM share_comments WHERE id=? AND visitorId=? AND deletedAt IS NULL")
      .get(change.id,visitor,change.id,visitor);
    if(!own)return false;
    db.prepare("INSERT INTO comment_options(id,notify) VALUES(?,?) ON CONFLICT(id) DO UPDATE SET notify=excluded.notify").run(change.id,Number(change.notify));
    return true;
  }
  const account=db.prepare("SELECT email FROM confirmed_readers WHERE visitorId=?").get(visitor);
  if(!account||typeof change.topic!=="string")return false;
  if(change.notify)db.prepare("DELETE FROM notification_mutes WHERE email=? AND topic=?").run(account.email,change.topic);
  else if(change.topic==="*")db.prepare("INSERT OR IGNORE INTO notification_mutes VALUES(?,'*')").run(account.email);
  else return false;
  return true;
}
