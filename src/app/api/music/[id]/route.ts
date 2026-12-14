/**
 * 网易云歌曲音频代理：取外链真实地址后流式转发（支持 Range，便于拖动进度）
 */
import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^\d{3,12}$/.test(id)) return NextResponse.json({ error: "无效的歌曲 ID" }, { status: 400 });

  try {
    const head = await fetch(`https://music.163.com/song/media/outer/url?id=${id}.mp3`, {
      redirect: "manual",
      signal: AbortSignal.timeout(8000),
    });
    const location = head.headers.get("location");
    if (!location || location.includes("music.163.com/404")) {
      return NextResponse.json({ error: "这首歌无法播放" }, { status: 404 });
    }
    const target = new URL(location, "https://music.163.com");
    if (!target.hostname.endsWith(".music.126.net")) {
      return NextResponse.json({ error: "无法播放" }, { status: 404 });
    }

    const range = request.headers.get("range");
    const upstream = await fetch(target, {
      headers: range ? { range } : undefined,
      signal: AbortSignal.timeout(20000),
    });
    const headers = new Headers({ "content-type": upstream.headers.get("content-type") ?? "audio/mpeg", "accept-ranges": "bytes" });
    for (const name of ["content-length", "content-range"]) {
      const value = upstream.headers.get(name);
      if (value) headers.set(name, value);
    }
    return new Response(upstream.body, { status: upstream.status, headers });
  } catch {
    return NextResponse.json({ error: "音频获取失败" }, { status: 502 });
  }
}
