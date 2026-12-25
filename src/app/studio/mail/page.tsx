import {revalidatePath} from "next/cache";
import {redirect} from "next/navigation";
import {requireStudio} from "@/components/studio/studio-auth-guard";
import {MailContent} from "@/components/studio/mail-content";
import {ConfirmAction} from "@/components/studio/confirm-action";
import {MailTemplate} from "@/components/studio/mail-template";
import {mailRules} from "@/lib/server/interaction";
import {getDb} from "@/lib/server/db";
import {transaction,writeAppMeta} from "@/lib/server/store";

const path="/studio/mail";
export const metadata={title:"邮件中心",robots:{index:false,follow:false}};

async function save(form:FormData){
  "use server";
  await requireStudio(path);
  const config={author:form.has("author"),guest:form.has("guest"),
    subject:String(form.get("subject")??"").replace(/[\r\n]+/g," ").trim().slice(0,160),
    body:String(form.get("body")??"").trim().slice(0,4000)};
  await writeAppMeta("interaction.mail",JSON.stringify(config));
  revalidatePath("/","layout");
  redirect(path+"?status=saved");
}

async function revoke(form:FormData){
  "use server";
  await requireStudio(path);
  const db=getDb();
  const changed=transaction(()=>{
    const row=db.prepare("DELETE FROM reader_tokens WHERE rowid=? AND expires=? AND topic IS NULL RETURNING digest")
      .get(Number(form.get("id")),Number(form.get("expires")));
    if(!row)return false;
    db.prepare("DELETE FROM mail_queue WHERE json_extract(payload,'$.claim')=?").run(row.digest);
    return true;
  });
  revalidatePath(path);
  redirect(path+"?status="+(changed?"revoked":"stale"));
}

export default async function StudioMailPage({searchParams}:{searchParams:Promise<{status?:string}>}){
  await requireStudio(path);
  const {status}=await searchParams;
  const rules=mailRules(),db=getDb();
  const claims=db.prepare("SELECT rowid id,email,expires FROM reader_tokens WHERE topic IS NULL AND expires>unixepoch('subsec')*1000 ORDER BY expires").all();
  const muted=db.prepare("SELECT email,topic FROM notification_mutes ORDER BY email,topic").all();
  const mask=(email:unknown)=>String(email).replace(/^(.).*@/,"$1***@");
  return <MailContent>
    {status&&<p role="status" className="font-bold">{status==="saved"?"通知设置已保存":status==="revoked"?"认领申请已撤销":"请求已变化，请刷新"}</p>}
    <details className="rule-sheet" open={status==="saved"}>
      <summary>回复通知与邮件模板</summary>
      <form action={save}>
        <div className="rule-grid">
          <label>博主回复时通知<input type="checkbox" name="author" defaultChecked={rules.author}/></label>
          <label>访客回复时通知<input type="checkbox" name="guest" defaultChecked={rules.guest}/></label>
        </div>
        <p className="mb-3 text-sm">仅影响新回复，已排队的邮件可在下方取消。访客的退订和单条通知偏好优先。</p>
        <MailTemplate initial={{subject:rules.subject,body:rules.body}}/>
        <button className="studio-action studio-action-primary">保存通知设置</button>
      </form>
    </details>
    <details className="rule-sheet" open={status==="revoked"||status==="stale"}>
      <summary>邮箱认领与退订</summary>
      <h3 className="mt-5 font-bold">待验证 · {claims.length}</h3>
      <p className="text-sm my-2">六位验证码有效期为 15 分钟，重发、验证成功或连续输错 5 次后失效。此处仅显示申请记录。</p>
      {claims.map(c=><div className="flex gap-4 flex-wrap items-center border-b border-line py-2" key={String(c.id)}>
        <span>{mask(c.email)}</span><span>{new Date(Number(c.expires)).toLocaleString("zh-CN",{timeZone:"Asia/Shanghai"})} 到期</span>
        <ConfirmAction action={revoke} label="撤销申请" description="验证码会立即失效，同时取消待发送的认领邮件。" fields={{id:String(c.id),expires:String(c.expires)}}/>
      </div>)}
      <h3 className="mt-5 font-bold">退订记录 · {muted.length}</h3>
      <div className="max-h-72 overflow-auto">{muted.map((m,i)=><p key={i} className="border-b border-line py-2 break-all">{mask(m.email)} · {m.topic==="*"?"全局退订":String(m.topic)}</p>)}</div>
    </details>
  </MailContent>;
}
