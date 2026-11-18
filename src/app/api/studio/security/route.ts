/**
 * 工作台安全状态
 * GET /api/studio/security
 * 返回动态验证状态、恢复码剩余数量、当前 IP、常用 IP 与最近登录事件
 */
import { NextResponse } from "next/server";
import { requireStudio, getStudioSessionDays } from "@/lib/server/auth";
import { getClientIp } from "@/lib/server/request-ip";
import {
  getRecoveryCodesRemaining,
  readLoginEvents,
  readTotpState,
  readTrustedIps,
} from "@/lib/server/studio-security";

export async function GET(request: Request) {
  const denied = await requireStudio();
  if (denied) return denied;

  try {
    const state = await readTotpState();
    const [recoveryCodesRemaining, trustedIps, loginEvents] = await Promise.all([
      getRecoveryCodesRemaining(),
      readTrustedIps(),
      readLoginEvents(),
    ]);

    return NextResponse.json({
      totpEnabled: state.enabled,
      totpBroken: state.broken,
      enabledAt: state.enabledAt,
      recoveryCodesRemaining,
      currentIp: getClientIp(request),
      trustedIps,
      loginEvents,
      sessionDays: getStudioSessionDays(),
    });
  } catch {
    return NextResponse.json(
      { error: "读取安全设置失败，请稍后重试" },
      { status: 500 }
    );
  }
}
