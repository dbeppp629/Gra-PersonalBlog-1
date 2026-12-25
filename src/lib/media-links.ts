/**
 * 外部媒体链接解析（客户端与服务端共用）
 */

/** 封面只接受本站媒体地址或 http(s) 图片；非法或空值返回 undefined */
export function parseCover(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  const v = value.trim();
  return v.startsWith("/api/media/file/") || /^https?:\/\//i.test(v) ? v : undefined;
}

/** 酷狗 App 分享文案或单独的歌曲链接 */
export function parseKugouUrl(input: string): string | null {
  const raw = input.match(/https?:\/\/[^\s<>"'，。！？、【】《》（）]+/i)?.[0];
  if (!raw) return null;
  try {
    const url = new URL(raw.replace(/[.,;)]+$/, ""));
    if (!/(^|\.)kugou\.com$/.test(url.hostname) || url.username || url.password || url.port) return null;
    if (url.pathname === "/" && !url.search && !url.hash) return null;
    url.protocol = "https:";
    return url.href;
  } catch {
    return null;
  }
}

/** 从网易云歌曲链接或纯数字中取出歌曲 ID */
export function parseNeteaseId(input: string): string | null {
  const text = input.trim();
  if (/^\d{3,12}$/.test(text)) return text;
  const host = text.match(/https?:\/\/([^/?#\s]+)/i)?.[1];
  if (host && !/(^|\.)music\.163\.com$/i.test(host)) return null;
  const match = /[?&#/]id=(\d{3,12})/.exec(text) ?? /\/song\/(\d{3,12})/.exec(text);
  return match ? match[1] : null;
}

export function neteaseEmbedUrl(id: string, auto = false): string {
  return `https://music.163.com/outchain/player?type=2&id=${id}&auto=${auto ? 1 : 0}&height=66`;
}

/** 把 B 站 / YouTube 链接转成可嵌入的播放器地址；无法识别返回 null */
export function toVideoEmbedUrl(input: string): string | null {
  let url: URL;
  try {
    url = new URL(input.trim());
  } catch {
    return null;
  }
  const host = url.hostname.replace(/^www\./, "");

  if (host === "player.bilibili.com" || host === "youtube-nocookie.com") {
    return url.toString();
  }
  if (host === "bilibili.com" || host === "m.bilibili.com") {
    const bvid = /\/video\/(BV[0-9A-Za-z]+)/.exec(url.pathname)?.[1];
    if (!bvid) return null;
    const page = url.searchParams.get("p") ?? "1";
    return `https://player.bilibili.com/player.html?bvid=${bvid}&page=${encodeURIComponent(page)}&autoplay=0`;
  }
  let ytId: string | null = null;
  if (host === "youtu.be") ytId = url.pathname.slice(1);
  else if (host === "youtube.com" || host === "m.youtube.com") {
    ytId = url.searchParams.get("v") ?? /\/(?:embed|shorts)\/([\w-]{6,})/.exec(url.pathname)?.[1] ?? null;
  }
  if (ytId && /^[\w-]{6,20}$/.test(ytId)) {
    return `https://www.youtube-nocookie.com/embed/${ytId}`;
  }
  return null;
}
