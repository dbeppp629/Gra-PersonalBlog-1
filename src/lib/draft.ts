/**
 * 草稿自动保存工具（客户端）
 * 通过 /api/drafts 把编辑中的文章持久化到服务端（data/drafts.json），
 * 防止意外关闭/刷新导致内容丢失；换设备也能恢复。
 */

export interface ArticleDraft {
  title: string;
  content: string;
  tags?: string[];
  /** 保存时间戳（毫秒） */
  savedAt: number;
}

/** 读取草稿；无草稿或请求失败时返回 null */
export async function loadDraft(key: string): Promise<ArticleDraft | null> {
  try {
    const res = await fetch(`/api/drafts/${encodeURIComponent(key)}`, {
      cache: "no-store",
    });
    if (!res.ok) return null;
    const data = await res.json();
    return (data?.draft ?? null) as ArticleDraft | null;
  } catch {
    return null;
  }
}

/** 保存草稿（供防抖调用），成功返回保存时间戳 */
export async function saveDraft(
  key: string,
  title: string,
  content: string,
  tags: string[] = []
): Promise<number | null> {
  try {
    const res = await fetch("/api/drafts", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ key, title, content, tags }),
    });
    return res.ok ? Date.now() : null;
  } catch {
    return null;
  }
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
) {
  try {
    const blob = new Blob([JSON.stringify({ key, title, content, tags })], {
      type: "text/plain",
    });
    navigator.sendBeacon("/api/drafts", blob);
  } catch {
    /* 卸载阶段静默失败 */
  }
}

/** 正式发布/保存成功后清除草稿 */
export async function clearDraft(key: string) {
  try {
    await fetch(`/api/drafts/${encodeURIComponent(key)}`, { method: "DELETE" });
  } catch {
    /* ignore */
  }
}
