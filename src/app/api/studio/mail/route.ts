/**
 * 工作台邮箱设置 API
 * GET  /api/studio/mail   SMTP 配置（不含密码）、发送统计与最近发送日志
 * PUT  /api/studio/mail   保存 SMTP 配置 { host, port, secure, user, pass?, from }
 * POST /api/studio/mail   发送测试邮件 { to }
 */
import { NextResponse } from "next/server";
import { requireStudio } from "@/lib/server/auth";
import {
  getMailConfigView,
  saveMailConfig,
  sendTestMail,
} from "@/lib/server/mail";
import { readMailLogs, readMailStats } from "@/lib/server/store";
import { isValidEmail } from "@/lib/utils";

/** GET：配置状态 + 近 7 天统计 + 最近日志 */
export async function GET() {
  const denied = await requireStudio();
  if (denied) return denied;

  try {
    const since = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString();
    const [config, stats, logs] = await Promise.all([
      getMailConfigView(),
      readMailStats(since),
      readMailLogs(30),
    ]);
    return NextResponse.json({ config, stats, logs });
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

  const current = await getMailConfigView();
  if (!pass && !current.hasPassword) {
    return NextResponse.json(
      { error: "请填写 SMTP 密码 / 授权码" },
      { status: 400 }
    );
  }

  try {
    await saveMailConfig({ host, port, secure, user, pass, from });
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
