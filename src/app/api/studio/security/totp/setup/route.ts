/**
 * 生成动态验证待激活密钥
 * POST /api/studio/security/totp/setup
 * 返回 Base32 密钥、otpauth 链接与二维码 data URL
 */
import { NextResponse } from "next/server";
import { requireStudio } from "@/lib/server/auth";
import { createTotpSetup } from "@/lib/server/studio-security";

export async function POST() {
  const denied = await requireStudio();
  if (denied) return denied;

  try {
    const setup = await createTotpSetup();
    if (!setup) {
      return NextResponse.json(
        { error: "动态验证已启用，如需更换请先关闭" },
        { status: 409 }
      );
    }
    return NextResponse.json(setup);
  } catch {
    return NextResponse.json(
      { error: "生成动态验证密钥失败" },
      { status: 500 }
    );
  }
}
