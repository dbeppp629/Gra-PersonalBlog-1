/**
 * 移除常用登录 IP
 * DELETE /api/studio/security/ips?ip=1.2.3.4
 */
import { NextResponse } from "next/server";
import { requireStudio } from "@/lib/server/auth";
import { removeTrustedIp } from "@/lib/server/studio-security";

export async function DELETE(request: Request) {
  const denied = await requireStudio();
  if (denied) return denied;

  const ip = new URL(request.url).searchParams.get("ip")?.trim() ?? "";
  if (!ip) {
    return NextResponse.json({ error: "缺少 ip 参数" }, { status: 400 });
  }

  const removed = await removeTrustedIp(ip);
  if (!removed) {
    return NextResponse.json({ error: "该 IP 不在常用列表中" }, { status: 404 });
  }
  return NextResponse.json({ ok: true });
}
