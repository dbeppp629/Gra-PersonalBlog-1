import {getDb} from "@/lib/server/db";
import {transaction} from "@/lib/server/store";
/**
 * 工作台邮箱设置 API
 * GET  /api/studio/mail   SMTP 配置（不含密码）、发送统计与最近发送日志
 * PUT  /api/studio/mail   保存 SMTP 配置 { host, port, secure, user, pass?, from }
 * POST /api/studio/mail   发送测试邮件 { to }
 */
import { NextResponse } from "next/server";
import { requireStudio } from "@/lib/server/auth";
import {
  pendingMailCount,queuedMail,retryMail,mailOrigin,publicMailOrigin,
  getMailConfigView,
  saveMailConfig,
  sendTestMail,
} from "@/lib/server/mail";
import { readMailLogs, readMailStats } from "@/lib/server/store";
import { isValidEmail } from "@/lib/utils";

/** GET：配置状态 + 近 7 天统计 + 最近日志 */
export async function GET(request:Request) {
  const denied = await requireStudio();
  if (denied) return denied;

  try {
    const params=new URL(request.url).searchParams;
    const days=Number(params.get("days"));
    const after=[1,7,30].includes(days)?new Date(Date.now()-days*86400000).toISOString():"";
    const since = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString();
    const [config, stats, logs] = await Promise.all([
      getMailConfigView(),
      readMailStats(since),
      readMailLogs(30,params.get("recipient")?.trim().slice(0,254),params.get("status")??"",after),
    ]);
    const masked=logs.map(log=>({...log,toEmail:log.toEmail.replace(/^(.).*@/,"$1***@"),
      error:log.error?.replace(/[^\s<>@]+@[^\s<>@]+/g,"***")}));
    return NextResponse.json({ config, stats, logs:masked, pending:pendingMailCount(),queue:queuedMail(),
      origin:mailOrigin(), originFromEnv:!!process.env.SITE_URL?.trim() });
  } catch {
    return NextResponse.json(
      { error: "读取邮箱设置失败，请稍后重试" },
      { status: 500 }
    );
  }
}

/** PUT：保存 SMTP 配置（密码留空则沿用已保存的密码） */
export async function PUT(request: Request) {
  const denied = await requireStudio();
  if (denied) return denied;

  const body = await request.json().catch(() => null);
  const host = typeof body?.host === "string" ? body.host.trim() : "";
  const user = typeof body?.user === "string" ? body.user.trim() : "";
  const from = typeof body?.from === "string" ? body.from.trim() : "";
  const pass = typeof body?.pass === "string" ? body.pass.trim() : "";
  const secure = body?.secure === true;
  const port = Number(body?.port);

  if (!host || !user) {
    return NextResponse.json(
      { error: "请填写 SMTP 服务器与账号" },
      { status: 400 }
    );
  }
  if (!Number.isInteger(port) || port <= 0 || port > 65535) {
    return NextResponse.json({ error: "端口需在 1-65535 之间" }, { status: 400 });
  }
  if (from && !isValidEmail(from.replace(/^.*<|>$/g, ""))) {
    return NextResponse.json(
      { error: "发件人格式不正确，可填写 xxx@example.com 或 昵称 <xxx@example.com>" },
      { status: 400 }
    );
  }

  const siteUrl = !process.env.SITE_URL?.trim() && typeof body?.siteUrl === "string" ? body.siteUrl.trim() : undefined;
  if (siteUrl && !publicMailOrigin(siteUrl)) {
    return NextResponse.json({error:"请填写公开的 HTTPS 根地址，不含路径、查询参数和本机地址。"}, {status:400});
  }
  const current = await getMailConfigView();
  if (!pass && !current.hasPassword) {
    return NextResponse.json(
      { error: "请填写 SMTP 密码 / 授权码" },
      { status: 400 }
    );
  }

  try {
    await saveMailConfig({ host, port, secure, user, pass, from, siteUrl:siteUrl && publicMailOrigin(siteUrl) });
    return NextResponse.json({ ok: true, config: await getMailConfigView() });
  } catch {
    return NextResponse.json({ error: "保存失败，请稍后重试" }, { status: 500 });
  }
}

/** POST：向指定邮箱发送测试邮件，验证配置是否可用 */
export async function POST(request: Request) {
  const denied = await requireStudio();
  if (denied) return denied;

  const body = await request.json().catch(() => null);
  const to = typeof body?.to === "string" ? body.to.trim() : "";
  if (!isValidEmail(to)) {
    return NextResponse.json({ error: "请填写有效的收件邮箱" }, { status: 400 });
  }

  const result = await sendTestMail(to);
  if (!result.ok) {
    return NextResponse.json(
      { error: result.error ?? "发送失败，请检查配置" },
      { status: 502 }
    );
  }
  return NextResponse.json({ ok: true });
}

export async function PATCH(request:Request){
  const denied=await requireStudio();
  if(denied)return denied;
  const body=await request.json().catch(()=>null);
  if(typeof body?.id!=="string")return new Response(null,{status:400});
  const ok=body.cancel?transaction(()=>{
    const db=getDb();
    const row=db.prepare("DELETE FROM mail_queue WHERE id=? AND leaseUntil<=? RETURNING json_extract(payload,'$.claim') claim").get(body.id,Date.now());
    if(row?.claim)db.prepare("DELETE FROM reader_tokens WHERE digest=? AND topic IS NULL").run(row.claim);
    return !!row;
  }):retryMail(body.id);
  if(!ok)return NextResponse.json({error:"队列已变化，请刷新"},{status:409});
  return NextResponse.json({ok:true});
}
