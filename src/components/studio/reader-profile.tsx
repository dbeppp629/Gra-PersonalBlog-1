import {clearClaims} from "@/lib/server/mail-claim";
import {getDb} from "@/lib/server/db";
import {transaction} from "@/lib/server/store";
import {requireStudio} from "./studio-auth-guard";
import {ConfirmAction} from "./confirm-action";
import {VoteHistory} from "./vote-history";
import {revalidatePath} from "next/cache";

async function manage(form:FormData){
  "use server";
  await requireStudio("/studio/readers");
  const db=getDb(), id=String(form.get("id"));
  if(!db.prepare("SELECT 1 FROM visitors WHERE id=?").get(id))return;
  if(form.get("action")==="revoke"){
    transaction(()=>{
      db.prepare("DELETE FROM visitor_sessions WHERE visitorId=?").run(id);
      clearClaims(id);
    });
  }else{
    const days=Number(form.get("days"));
    if(days===0)db.prepare("DELETE FROM reader_blocks WHERE visitor=?").run(id);
    else if([1,7,30].includes(days))db.prepare("INSERT OR REPLACE INTO reader_blocks VALUES(?,?)").run(id,Date.now()+days*86400000);
  }
  revalidatePath("/studio/readers");
}

export function ReaderProfile({id,votes}:{id:string;votes?:string}){
  const db=getDb();
  const now=Number(db.prepare("SELECT unixepoch('subsec')*1000 now").get()?.now);
  const until=Number(db.prepare("SELECT untilTime FROM reader_blocks WHERE visitor=?").get(id)?.untilTime);
  const sessions=db.prepare("SELECT count(*) n FROM visitor_sessions WHERE visitorId=? AND expires>?").get(id,now);
  const muted=db.prepare("SELECT topic FROM notification_mutes WHERE email IN (SELECT lower(email) FROM confirmed_readers WHERE visitorId=?)").all(id);
  const comments=db.prepare(`
    WITH entries AS (
      SELECT id,createdAt FROM comments WHERE visitorId=? AND deletedAt IS NULL
      UNION ALL SELECT id,createdAt FROM share_comments WHERE visitorId=? AND deletedAt IS NULL
    ) SELECT min(createdAt) first,count(*) FILTER(WHERE o.notify=0) silent FROM entries e LEFT JOIN comment_options o ON e.id=o.id
  `).get(id,id);
  return <>
    <h3 className="text-2xl font-display font-black">访客档案</h3>
    <p className="my-2">首次留言 {comments?.first?String(comments.first).slice(0,10):"暂无"} · 有效会话 {Number(sessions?.n)} · 单条关闭通知 {Number(comments?.silent)}</p>
    <p className="break-all">邮箱退订记录 · {muted.map(m=>m.topic==="*"?"全部通知":String(m.topic)).join("、")||"无已认领邮箱的退订记录"}</p>
    <div className="flex flex-wrap items-center gap-3 py-4">
      {until>now&&<strong className="text-danger">禁言至 {new Date(until).toLocaleString("zh-CN",{timeZone:"Asia/Shanghai"})}</strong>}
      <form action={manage} className="flex gap-2">
        <input name="id" type="hidden" value={id}/>
        <select name="days" aria-label="禁言期限">{[1,7,30].map(n=><option value={n} key={n}>{n} 天</option>)}</select>
        <button className="studio-action">禁言</button>
      </form>
      {until>now&&<form action={manage}><input name="id" type="hidden" value={id}/><button name="days" value="0" className="ui-pill">解除禁言</button></form>}
      <ConfirmAction fields={{id,action:"revoke"}} label="撤销会话" description="退出该身份的所有设备并撤销待认领的验证码。未认领身份可能无法找回。" action={manage}/>
    </div>
    <VoteHistory visitor={id} page={votes}/>
    <h3 className="font-black text-xl">所选时段的留言与回复</h3>
  </>;
}
