/**
 * 博主工作台鉴权（服务端）
 *
 * - 访问密码来自 .env.local 的 STUDIO_PASSWORD
 * - 登录成功后签发 HMAC 签名令牌，写入 httpOnly Cookie
 * - 令牌格式：过期时间戳 + HMAC-SHA256 签名
 */
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { createHmac, timingSafeEqual } from "node:crypto";

/** 工作台会话 Cookie 名 */
export const STUDIO_COOKIE = "moon_studio_session";

/** 默认会话有效期：30 天 */
const DEFAULT_SESSION_DAYS = 30;
const DAY_MS = 24 * 60 * 60 * 1000;

/** 读取工作台访问密码（未配置返回空串） */
export function getStudioPassword(): string {
  return process.env.STUDIO_PASSWORD ?? "";
}

/**
 * 会话有效期（天）
 * 读取 .env.local 的 STUDIO_SESSION_DAYS，默认 30，限制在 1–365
 */
export function getStudioSessionDays(): number {
  const raw = Number(process.env.STUDIO_SESSION_DAYS);
  if (!Number.isFinite(raw)) return DEFAULT_SESSION_DAYS;
  return Math.min(365, Math.max(1, Math.floor(raw)));
}

/** 会话有效期（毫秒） */
export function getStudioSessionTtlMs(): number {
  return getStudioSessionDays() * DAY_MS;
}

/** 会话签名密钥：优先使用独立密钥，否则退化为访问密码 */
function getSessionSecret(): string {
  return process.env.STUDIO_SESSION_SECRET || process.env.STUDIO_PASSWORD || "";
}

/** 签发会话令牌（默认 30 天，可通过 STUDIO_SESSION_DAYS 调整） */
export function createStudioToken(
  now = Date.now(),
  ttlMs = getStudioSessionTtlMs()
): string {
  const expiresAt = String(now + ttlMs);
  const signature = createHmac("sha256", getSessionSecret())
    .update(expiresAt)
    .digest("hex");
  return `${expiresAt}.${signature}`;
}

/** 校验会话令牌：签名正确且未过期 */
export function verifyStudioToken(token: string | undefined): boolean {
  if (!token) return false;
  const secret = getSessionSecret();
  if (!secret) return false;

  const [expiresAtRaw, signature] = token.split(".");
  if (!expiresAtRaw || !signature) return false;

  const expiresAt = Number(expiresAtRaw);
  if (!Number.isFinite(expiresAt) || expiresAt <= Date.now()) return false;

  const expected = createHmac("sha256", secret)
    .update(expiresAtRaw)
    .digest("hex");
  const a = Buffer.from(signature, "hex");
  const b = Buffer.from(expected, "hex");
  return a.length === b.length && timingSafeEqual(a, b);
}

/** 当前请求是否已通过工作台鉴权 */
export async function isStudioAuthenticated(): Promise<boolean> {
  const store = await cookies();
  return verifyStudioToken(store.get(STUDIO_COOKIE)?.value);
}

/** 校验访问密码（定长比较，避免时序侧信道） */
export function verifyStudioPassword(input: string): boolean {
  const expected = getStudioPassword();
  if (!expected) return false;
  const a = Buffer.from(input);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

/**
 * API 鉴权：未登录返回 401 响应，已登录返回 null
 * 用法：const denied = await requireStudio(); if (denied) return denied;
 */
export async function requireStudio(): Promise<NextResponse | null> {
  if (await isStudioAuthenticated()) return null;
  return NextResponse.json(
    { error: "未登录或登录已过期" },
    { status: 401 }
  );
}
