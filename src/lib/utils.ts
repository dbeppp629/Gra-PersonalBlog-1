/**
 * 通用工具函数
 * - 日期格式化
 * - 阅读时间估算
 * - classname 拼接（TailwindCSS 类名）
 */

/**
 * 格式化日期为人类可读格式
 * @param date ISO 日期字符串或 Date 对象
 * @returns 格式化后的日期字符串，如 "2025年11月9日"
 */
export function formatDate(date: string | Date): string {
  const d = typeof date === "string" ? new Date(date) : date;
  return d.toLocaleDateString("zh-CN", {
    year: "numeric",
    month: "long",
    day: "numeric",
  });
}

/**
 * 格式化相对时间（如 "3 天前"、"刚刚"）
 * @param date ISO 日期字符串或 Date 对象
 * @returns 相对时间字符串
 */
export function formatRelativeTime(date: string | Date, now = Date.now()): string {
  const d = typeof date === "string" ? new Date(date) : date;
  const diff = now - d.getTime();

  const minutes = Math.floor(diff / 60000);
  const hours = Math.floor(diff / 3600000);
  const days = Math.floor(diff / 86400000);
  const months = Math.floor(diff / 2592000000);
  const years = Math.floor(diff / 31536000000);

  if (minutes < 1) return "刚刚";
  if (minutes < 60) return `${minutes} 分钟前`;
  if (hours < 24) return `${hours} 小时前`;
  if (days < 30) return `${days} 天前`;
  if (years < 1) return `${months} 个月前`;
  return `${years} 年前`;
}

/**
 * 本地日期键（YYYY-MM-DD），用于按天统计
 * 使用本地时区，保证与用户看到的日期一致
 */
export function formatDayKey(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

/**
 * 拼接 TailwindCSS 类名，自动过滤 falsy 值
 * @param classes 可变参数，每个参数可以是字符串、数组或条件对象
 * @returns 拼接后的类名字符串
 */
export function cn(...classes: Array<string | false | undefined | null>): string {
  return classes.filter(Boolean).join(" ");
}

/**
 * 生成简单的唯一 ID（用于评论等临时场景）
 */
export function generateId(): string {
  return Math.random().toString(36).slice(2, 15);
}

/** 校验邮箱格式（客户端与服务端共用，仅做基本格式判断） */
export function isValidEmail(value: string): boolean {
  const email = value.trim();
  if (email.length > 254) return false;
  const [local, domain, ...extra] = email.split("@");
  if (!local || local.length > 64 || !domain || extra.length || !domain.includes(".")) return false;
  return local.split(".").every(part => /^[a-zA-Z0-9!#$%&'*+/=?^_`{|}~-]+$/.test(part))
    && domain.split(".").every(label => /^[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?$/.test(label))
    && /\.[a-zA-Z][a-zA-Z0-9-]+$/.test(domain);
}

/** 转义写入 HTML 属性的动态文本，防止属性边界被截断 */
export function escapeHtmlAttribute(value: string): string {
  const entities: Record<string, string> = {
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  };
  return value.replace(/[&<>"']/g, (char) => entities[char]);
}

/** 编辑器链接仅允许导航协议或相对地址，拒绝 javascript:/data: 等可执行协议 */
export function isSafeLinkUrl(value: string): boolean {
  if (!value.trim()) return false;
  try {
    const url = new URL(value.trim(), "https://relative.invalid");
    return ["http:", "https:", "ftp:", "mailto:", "tel:"].includes(url.protocol);
  } catch {
    return false;
  }
}

export function formatTime(iso: string | null): string {
  if (!iso) return "—";
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? "—" : date.toLocaleString("zh-CN", { hour12:false });
}
