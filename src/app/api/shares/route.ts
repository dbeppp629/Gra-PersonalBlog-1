/**
 * 分享 API
 * GET    /api/shares?kind=   公开列表
 * POST   /api/shares         发布 { kind, text, url, title? }（博主）
 * DELETE /api/shares?id=     删除（博主）
 */
import { NextResponse } from "next/server";
import { requireStudio } from "@/lib/server/auth";
import { addShare, deleteShare, listShares, SHARE_KINDS, type ShareKind } from "@/lib/server/shares";
import { parseNeteaseId, toVideoEmbedUrl } from "@/lib/media-links";

const str = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");

export async function GET(request: Request) {
  const kind = new URL(request.url).searchParams.get("kind");
  const valid = SHARE_KINDS.includes(kind as ShareKind) ? (kind as ShareKind) : undefined;
  return NextResponse.json({ shares: listShares(valid) });
}

export async function POST(request: Request) {
  const denied = await requireStudio();
  if (denied) return denied;
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  const kind = body?.kind as ShareKind;
  if (!SHARE_KINDS.includes(kind)) return NextResponse.json({ error: "类型不正确" }, { status: 400 });

  const text = str(body?.text, 300);
  const raw = str(body?.url, 500);
  let url = raw;
  let title = str(body?.title, 80);

  if (kind === "image" || kind === "video") {
    if (!raw.startsWith("/api/media/file/")) {
      return NextResponse.json({ error: "请先上传文件" }, { status: 400 });
    }
  } else if (kind === "embed") {
    const embed = toVideoEmbedUrl(raw);
    if (!embed) return NextResponse.json({ error: "仅支持 B 站 / YouTube 视频链接" }, { status: 400 });
    url = embed;
  } else if (kind === "music") {
    const id = parseNeteaseId(raw);
    if (!id) return NextResponse.json({ error: "无法识别网易云歌曲链接或 ID" }, { status: 400 });
    if (!title) return NextResponse.json({ error: "请填写歌名" }, { status: 400 });
    // 无版权 / VIP 歌曲在嵌入播放器里放不出来，发布前检查可播放性
    const probe = await fetch(`https://music.163.com/song/media/outer/url?id=${id}.mp3`, {
      redirect: "manual",
      signal: AbortSignal.timeout(5000),
    }).catch(() => null);
    if (probe && (probe.headers.get("location") ?? "").includes("music.163.com/404")) {
      return NextResponse.json({ error: "这首歌没有版权或需要会员，网页里无法播放，请换一首" }, { status: 400 });
    }
    url = id;
  } else {
    if (!/^https?:\/\//i.test(raw)) return NextResponse.json({ error: "请填写 http(s) 链接" }, { status: 400 });
    if (!title) title = new URL(raw).hostname.replace(/^www\./, "");
  }
  if (!text && kind !== "music") return NextResponse.json({ error: "请写一句话" }, { status: 400 });

  return NextResponse.json({ share: addShare({ kind, text, url, title }) });
}

export async function DELETE(request: Request) {
  const denied = await requireStudio();
  if (denied) return denied;
  const id = new URL(request.url).searchParams.get("id") ?? "";
  return deleteShare(id)
    ? NextResponse.json({ ok: true })
    : NextResponse.json({ error: "分享不存在" }, { status: 404 });
}
