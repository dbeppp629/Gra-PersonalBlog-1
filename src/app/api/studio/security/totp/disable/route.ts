/**
 * 关闭动态验证
 * POST /api/studio/security/totp/disable { password, code }
 * 需要密码 + 动态码/恢复码双重确认
 */
import { NextResponse } from "next/server";
import { requireStudio, verifyStudioPassword } from "@/lib/server/auth";
import {
  disableTotp,
  readTotpState,
  verifySecondFactor,
} from "@/lib/server/studio-security";

export async function POST(request: Request) {
  const denied = await requireStudio();
  if (denied) return denied;

  const body = await request.json().catch(() => null);
  const password = typeof body?.password === "string" ? body.password : "";
  const code = typeof body?.code === "string" ? body.code : "";

  if (!verifyStudioPassword(password)) {
    return NextResponse.json({ error: "密码错误" }, { status: 401 });
  }

  const state = await readTotpState();
  if (!state.enabled) {
    return NextResponse.json({ error: "动态验证尚未启用" }, { status: 400 });
  }

  // 敏感操作不消耗用户当前的动态码与恢复码
  const verified = await verifySecondFactor(code, { consume: false });
  if (!verified.ok) {
    return NextResponse.json(
      { error: "动态验证码或恢复码不正确" },
      { status: 401 }
    );
  }

  await disableTotp();
  return NextResponse.json({ ok: true });
}
