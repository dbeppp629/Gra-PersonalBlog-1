/**
 * 启用动态验证
 * POST /api/studio/security/totp/enable { code }
 * 校验待激活密钥的 6 位动态码，成功返回 8 个一次性恢复码
 */
import { NextResponse } from "next/server";
import { requireStudio } from "@/lib/server/auth";
import { enableTotp } from "@/lib/server/studio-security";

export async function POST(request: Request) {
  const denied = await requireStudio();
  if (denied) return denied;

  const body = await request.json().catch(() => null);
  const code = typeof body?.code === "string" ? body.code : "";
  if (!code.trim()) {
    return NextResponse.json({ error: "请输入验证器上的 6 位动态码" }, { status: 400 });
  }

  try {
    const result = await enableTotp(code);
    if (result.ok) {
      return NextResponse.json({ ok: true, recoveryCodes: result.recoveryCodes });
    }

    switch (result.reason) {
      case "already-enabled":
        return NextResponse.json({ error: "动态验证已启用" }, { status: 409 });
      case "expired":
        return NextResponse.json(
          { error: "验证已过期或尝试次数过多，请重新生成二维码" },
          { status: 400 }
        );
      case "broken":
        return NextResponse.json(
          { error: "动态验证密钥已损坏，请检查数据库" },
          { status: 500 }
        );
      default:
        return NextResponse.json({ error: "动态码不正确" }, { status: 400 });
    }
  } catch {
    return NextResponse.json({ error: "启用动态验证失败" }, { status: 500 });
  }
}
