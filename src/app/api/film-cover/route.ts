/** 从已发布的 B 站分享页读取公开封面。失败时客户端回退到原播放器。 */
import { listShares } from "@/lib/server/shares";

export async function GET(request: Request) {
  const id = new URL(request.url).searchParams.get("id");
  const share = listShares("embed").find(s => s.id === id);
  const bv = share && new URL(share.url).searchParams.get("bvid");
  if (!bv || !/^BV[a-zA-Z0-9]{10}$/.test(bv)) return new Response(null, { status: 404 });
  try {
    const signal = AbortSignal.timeout(6000);
    const page = await fetch(`https://www.bilibili.com/video/${bv}/`, { signal, next: { revalidate: 86400 } });
    const src = (await page.text()).match(/<meta[^>]+property="og:image"[^>]+content="([^"]+)"/i)?.[1];
    if (!src || !/^https:\/\/i\d+\.hdslb\.com\/bfs\//.test(src)) throw Error();
    const cover = await fetch(src, { signal, redirect: "error", next: { revalidate: 86400 } });
    const type = cover.headers.get("content-type") ?? "";
    if (!cover.ok || !/^image\/(jpeg|png|webp|avif)/.test(type)) throw Error();
    return new Response(cover.body, { headers: {
      "Content-Type": type, "Cache-Control": "public, max-age=86400, stale-while-revalidate=604800",
    } });
  } catch {
    return new Response(null, { status: 502 });
  }
}
