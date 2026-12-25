/**
 * 分享 API
 * GET    /api/shares?kind=   公开列表
 * POST   /api/shares         发布 { kind, text, url, title? }（博主）
 * PUT    /api/shares?id=     修改原分享（博主）
 * DELETE /api/shares?id=     删除（博主）
 */
import { NextResponse } from "next/server";
import { requireStudio } from "@/lib/server/auth";
import { hasMedia } from "@/lib/server/media";
import { changeShareGroup, addShare, deleteShare, findShare, updateShare, listShares, SHARE_KINDS, type ShareKind } from "@/lib/server/shares";
import { parseKugouUrl, parseNeteaseId, toVideoEmbedUrl } from "@/lib/media-links";

const str = (v: unknown) => (typeof v === "string" ? v.trim() : "");

export async function GET(request: Request) {
  const kind = new URL(request.url).searchParams.get("kind");
  const valid = SHARE_KINDS.includes(kind as ShareKind) ? (kind as ShareKind) : undefined;
  const manage = new URL(request.url).searchParams.get("manage")==="1";
  if (manage) {
    const denied=await requireStudio();
    if(denied)return denied;
  }
  return NextResponse.json({shares:listShares(valid,manage), now:new Date().toISOString()},{headers:{"Cache-Control":"private, no-store"}});
}

export function POST(request: Request) {
  return save(request);
}

export function PUT(request: Request) {
  return save(request, new URL(request.url).searchParams.get("id")?.trim() ?? "");
}

async function save(request: Request, id?: string) {
  const denied = await requireStudio();
  if (denied) return denied;
  const current = id ? findShare(id,true) : undefined;
  if (id !== undefined && !current) return NextResponse.json({ error: "分享不存在或已移入回收站" }, { status: 404 });
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  const kind = body?.kind as ShareKind;
  if (!SHARE_KINDS.includes(kind)) return NextResponse.json({ error: "类型不正确" }, { status: 400 });

  const text = str(body?.text);
  const raw = str(body?.url);
  let url = raw;
  let title = str(body?.title);
  if (text.length > 300 || title.length > 80 || raw.length > 500) {
    return NextResponse.json({ error: "正文最多 300 字，标题最多 80 字，链接最多 500 字" }, { status: 400 });
  }
  const sameSource = current?.kind === kind && current.url === raw;

  if (kind === "image" || kind === "video") {
    if (!sameSource && !hasMedia(raw, kind)) {
      return NextResponse.json({ error: "请先上传文件" }, { status: 400 });
    }
  } else if (kind === "embed") {
    const embed = toVideoEmbedUrl(raw);
    if (!embed) return NextResponse.json({ error: "仅支持 B 站 / YouTube 视频链接" }, { status: 400 });
    url = embed;
  } else if (kind === "music") {
    if (!title) return NextResponse.json({ error: "请填写歌名" }, { status: 400 });
    const kugou = parseKugouUrl(raw);
    if (kugou) {
      url = kugou;
    } else {
      const id = parseNeteaseId(raw);
      if (!id) return NextResponse.json({ error: "请粘贴酷狗歌曲分享链接、网易云歌曲链接或网易云歌曲 ID" }, { status: 400 });
      // 无版权 / VIP 歌曲在嵌入播放器里放不出来，发布前检查可播放性
      const probe = sameSource ? null : await fetch(`https://music.163.com/song/media/outer/url?id=${id}.mp3`, {
        redirect: "manual",
        signal: AbortSignal.timeout(5000),
      }).catch(() => null);
      if (probe && (probe.headers.get("location") ?? "").includes("music.163.com/404")) {
        return NextResponse.json({ error: "这首歌没有版权或需要会员，网页里无法播放，请换一首" }, { status: 400 });
      }
      url = id;
    }
  } else if (kind === "link") {
    if (!/^https?:\/\//i.test(raw)) return NextResponse.json({ error: "请填写 http(s) 链接" }, { status: 400 });
    try {
      const parsed = new URL(raw);
      if (!title) title = parsed.hostname.replace(/^www\./, "");
    } catch {
      return NextResponse.json({ error: "请填写完整的网址" }, { status: 400 });
    }
  }
  if (["movie","game","text"].includes(kind)) {
    url = kind==="text"?"":raw;
    if(url && !sameSource && !hasMedia(url,"image"))return NextResponse.json({error:"海报素材不可用"},{status:400});
    if (kind !== "text" && !title) return NextResponse.json({error:"请填写作品名"},{status:400});
  }
  if (!text && kind !== "music") return NextResponse.json({ error: "请写一句话" }, { status: 400 });

  const gallery:string[]=kind==="image" && Array.isArray(body?.gallery)?[...new Set<string>(body.gallery)].filter(item=>item!==url):[];
  if(gallery.length>8 || gallery.some(item=>typeof item!=="string" || item.length>500 || !hasMedia(item,"image")))
    return NextResponse.json({error:"最多九张图片，请检查素材是否可用"},{status:400});
  const now = new Date().toISOString();
  let publishAt: string | undefined;
  if (body?.publishAt) {
    const scheduled=new Date(str(body.publishAt));
    if(!Number.isFinite(scheduled.getTime()) || scheduled.toISOString()<=now || (current && current.createdAt<=now))
      return NextResponse.json({error:"仅新分享或定时分享可设置未来的发布时间"},{status:400});
    publishAt=scheduled.toISOString();
  } else if (current && current.createdAt>now && body?.publishAt===null) publishAt=now;
  const fields=(body?.attributes??{}) as Record<string,unknown>;
  const work=kind==="movie"||kind==="game";
  const cover=kind==="music"||kind==="link"?str(fields.cover):"";
  if (cover&&!hasMedia(cover,"image"))return NextResponse.json({error:"封面素材不可用"},{status:400});
  const attributes={
    pinned:fields.pinned===true,
    category:str(fields.category).slice(0,28),
    ...(cover?{cover}:{}),
    ...(work?{
      status:str(fields.status).slice(0,12),
      spoiler:fields.spoiler===true,
      score:typeof fields.score==="number"&&fields.score>=1&&fields.score<=10?fields.score:undefined,
      year:/^\d{4}$/.test(str(fields.year))?str(fields.year):undefined,
      platform:kind==="game"?str(fields.platform).slice(0,30):undefined,
      hours:kind==="game"&&typeof fields.hours==="number"&&fields.hours>=0&&fields.hours<100000?fields.hours:undefined
    }:{})
  };
  const input = { attributes, kind, text, url, title, gallery, shelfOnly:Number(["movie","game","music","link"].includes(kind) && body?.shelfOnly === true), detail:["movie","game"].includes(kind) ? str(body?.detail).slice(0,100) : "" };
  const share = current ? updateShare(current.id, input,publishAt) : addShare(input,publishAt);
  return share ? NextResponse.json({ share })
    : NextResponse.json({ error: "分享不存在或已移入回收站" }, { status: 404 });
}

export async function DELETE(request: Request) {
  const denied = await requireStudio();
  if (denied) return denied;
  const id = new URL(request.url).searchParams.get("id") ?? "";
  return deleteShare(id)
    ? NextResponse.json({ ok: true })
    : NextResponse.json({ error: "分享不存在" }, { status: 404 });
}

export async function PATCH(request:Request) {
  const denied=await requireStudio();
  if(denied)return denied;
  const body=await request.json().catch(()=>null);
  const kind=body?.kind;
  const name=str(body?.name);
  const next=str(body?.next);
  if(!["music","link","game"].includes(kind) || !name || typeof body.next!=="string" ||
    next.length>(kind==="game"?30:28) || !Array.isArray(body.ids) || !body.ids.every((id:unknown)=>typeof id==="string")){
    return NextResponse.json({error:"分组参数不正确"},{status:400});
  }
  if(!changeShareGroup(kind,name,next,body.ids))return NextResponse.json({error:"分组已变化"},{status:409});
  return NextResponse.json({ok:true});
}
