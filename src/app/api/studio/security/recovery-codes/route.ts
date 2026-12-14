/**
 * 重新生成恢复码
 * POST /api/studio/security/recovery-codes { password, code }
 * 需要密码 + 动态码/恢复码确认，旧恢复码全部作废
 */
import { NextResponse } from "next/server";
import { requireStudio, verifyStudioPassword } from "@/lib/server/auth";
import {
  readTotpState,
  regenerateRecoveryCodes,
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
    return NextResponse.json({ error: "请先启用动态验证" }, { status: 400 });
  }

  // 不消耗当次使用的动态码/恢复码
  const verified = await verifySecondFactor(code, { consume: false });
  if (!verified.ok) {
    return NextResponse.json(
      { error: "动态验证码或恢复码不正确" },
      { status: 401 }
    );
  }

  const recoveryCodes = await regenerateRecoveryCodes();
  return NextResponse.json({ ok: true, recoveryCodes });
}
