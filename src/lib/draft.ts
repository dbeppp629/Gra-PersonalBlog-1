/**
 * 草稿自动保存工具（客户端）
 * 通过 /api/drafts 把编辑中的文章持久化到服务端（SQLite），
 * 防止意外关闭/刷新导致内容丢失；换设备也能恢复。
 */

export interface ArticleDraft {
  title: string;
  content: string;
  tags?: string[];
  /** 保存时间戳（毫秒） */
  savedAt: number;
}

export function hasDraftContent(title: string, content: string): boolean {
  return Boolean(title.trim() || content.replace(/<[^>]*>/g, "").trim() || /<(?:img|video|audio)\b/i.test(content));
}

/** 读取草稿；不存在时返回 null，请求失败时抛出错误 */
export async function loadDraft(key: string): Promise<ArticleDraft | null> {
  const res = await fetch(`/api/drafts/${encodeURIComponent(key)}`, {
    cache: "no-store",
  });
  if (!res.ok) throw new Error("草稿加载失败");
  const data = await res.json();
  return (data?.draft ?? null) as ArticleDraft | null;
}

/** 保存草稿（供防抖调用），成功返回保存时间戳 */
export const rescueKey="moon.rescue.";
function backup(key:string,draft:ArticleDraft){
  try {localStorage.setItem(rescueKey+key,JSON.stringify(draft))} catch {}
}
function discard(key:string,savedAt?:number){
  try {
    if(!savedAt || JSON.parse(localStorage.getItem(rescueKey+key)||"null")?.savedAt===savedAt)localStorage.removeItem(rescueKey+key);
  }catch{}
}

export async function saveDraft(
  key: string,
  title: string,
  content: string,
  tags: string[] = []
): Promise<number> {
  const savedAt=Date.now();
  backup(key,{title,content,tags,savedAt});
  const res = await fetch("/api/drafts", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ key, title, content, tags }),
  });
  if (!res.ok) throw new Error("草稿保存失败");
  discard(key,savedAt);
  return Date.now();
}

/**
 * 页面关闭/刷新前的兜底保存
 * sendBeacon 在页面卸载时也能可靠发出；服务端兼容 text/plain 解析
 */
export function beaconDraft(
  key: string,
  title: string,
  content: string,
  tags: string[] = []
): boolean {
  try {
    backup(key,{title,content,tags,savedAt:Date.now()});
    const blob = new Blob([JSON.stringify({ key, title, content, tags })], {
      type: "text/plain",
    });
    return navigator.sendBeacon("/api/drafts", blob);
  } catch {
    return false;
  }
}

/** 正式发布/保存成功后清除草稿 */
export async function clearDraft(key: string) {
  const res = await fetch(`/api/drafts/${encodeURIComponent(key)}`, { method: "DELETE" });
  if (!res.ok) throw new Error("草稿清理失败");
  discard(key);
}
