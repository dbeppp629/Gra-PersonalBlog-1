/**
 * 工作台登录 API
 * POST /api/studio/login { password, code?, rememberMe? }
 *
 * 流程：限流 → 密码 → 动态验证（如已启用）→ 记录 IP → 签发 Cookie
 * - 密码正确但缺少动态码：200 { ok: false, requiresTotp: true }，不签发 Cookie
 * - 动态码/恢复码错误：401 { error, requiresTotp: true }
 * - 失败过多：429 + Retry-After
 * - rememberMe=true：持久 Cookie（默认 30 天）；否则为会话 Cookie
 */
import { NextResponse } from "next/server";
import {
  STUDIO_COOKIE,
  createStudioToken,
  getStudioPassword,
  getStudioSessionTtlMs,
  verifyStudioPassword,
} from "@/lib/server/auth";
import {
  checkLoginRateLimit,
  recordLoginFailure,
  resetLoginRateLimit,
} from "@/lib/server/login-rate-limit";
import { getClientIp } from "@/lib/server/request-ip";
import {
  readTotpState,
  recordLoginSuccess,
  verifySecondFactor,
} from "@/lib/server/studio-security";

const DAY_MS = 24 * 60 * 60 * 1000;

export async function POST(request: Request) {
  if (!getStudioPassword()) {
    return NextResponse.json(
      { error: "服务端未配置 STUDIO_PASSWORD，请在 .env.local 中设置" },
      { status: 500 }
    );
  }

  const ip = getClientIp(request);

  const limit = checkLoginRateLimit(ip);
  if (!limit.allowed) {
    return NextResponse.json(
      {
        error: `尝试次数过多，请 ${Math.ceil(limit.retryAfterSec / 60)} 分钟后再试`,
      },
      {
        status: 429,
        headers: { "Retry-After": String(limit.retryAfterSec) },
      }
    );
  }

  const body = await request.json().catch(() => null);
  const password = typeof body?.password === "string" ? body.password : "";
  const code = typeof body?.code === "string" ? body.code : "";
  const rememberMe = body?.rememberMe === true;

  if (!verifyStudioPassword(password)) {
    recordLoginFailure(ip);
    return NextResponse.json({ error: "密码错误" }, { status: 401 });
  }

  let totpState: Awaited<ReturnType<typeof readTotpState>>;
  try {
    totpState = await readTotpState();
  } catch {
    return NextResponse.json(
      { error: "安全数据读取失败，请检查服务端数据库" },
      { status: 500 }
    );
  }

  // 密钥存在但损坏时绝不允许退化为仅密码登录
  if (totpState.broken) {
    return NextResponse.json(
      { error: "动态验证密钥已损坏，请检查 data/moon.db 后重试" },
      { status: 500 }
    );
  }

  let method: "totp" | "recovery" | "password" = "password";

  if (totpState.enabled) {
    // 第一步只验密码，提示前端展开动态码输入
    if (!code.trim()) {
      return NextResponse.json({ ok: false, requiresTotp: true });
    }

    const result = await verifySecondFactor(code, { consume: true, ip });
    if (!result.ok) {
      recordLoginFailure(ip);
      return NextResponse.json(
        { error: "动态验证码或恢复码不正确", requiresTotp: true },
        { status: 401 }
      );
    }
    method = result.method ?? "totp";
  }

  // 记录常用 IP 与登录事件；失败不影响本次登录
  let isNewIp = false;
  try {
    const recorded = await recordLoginSuccess(ip, method);
    isNewIp = recorded.isNewIp;
  } catch {
    // 忽略记录失败
  }

  resetLoginRateLimit(ip);

  const ttlMs = getStudioSessionTtlMs();
  const response = NextResponse.json({
    ok: true,
    isNewIp,
    totpEnabled: totpState.enabled,
    sessionDays: Math.round(ttlMs / DAY_MS),
  });

  const cookieBase = {
    httpOnly: true,
    sameSite: "lax" as const,
    secure: process.env.NODE_ENV === "production",
    path: "/",
  };

  response.cookies.set(
    STUDIO_COOKIE,
    createStudioToken(Date.now(), ttlMs),
    // 勾选「记住我」才写 maxAge；否则为浏览器会话 Cookie
    rememberMe
      ? { ...cookieBase, maxAge: Math.floor(ttlMs / 1000) }
      : cookieBase
  );

  return response;
}
