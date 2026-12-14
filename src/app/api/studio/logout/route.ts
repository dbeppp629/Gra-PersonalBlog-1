/**
 * 工作台退出登录 API
 * POST /api/studio/logout
 * 清除会话 Cookie
 */
import { NextResponse } from "next/server";
import { STUDIO_COOKIE } from "@/lib/server/auth";

export async function POST() {
  const response = NextResponse.json({ ok: true });
  response.cookies.set(STUDIO_COOKIE, "", {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 0,
  });
  return response;
}
