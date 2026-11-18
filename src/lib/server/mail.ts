/**
 * 邮件通知（仅服务端使用）
 *
 * 配置优先级：工作台「邮箱设置」保存到数据库的配置 > .env.local 环境变量。
 * 环境变量：
 * - SMTP_HOST    SMTP 服务器地址（如 smtp.163.com）
 * - SMTP_PORT    端口，默认 465
 * - SMTP_SECURE  是否使用 SSL，默认端口 465 时开启
 * - SMTP_USER    登录账号
 * - SMTP_PASS    密码 / 授权码
 * - SMTP_FROM    发件人，默认使用 SMTP_USER
 *
 * 未配置时跳过发送并输出日志，不影响评论发布。
 */
import nodemailer from "nodemailer";
import {
  appendMailLog,
  readAppMeta,
  writeAppMetaBatch,
} from "@/lib/server/store";
import { generateId } from "@/lib/utils";

/** 有效的 SMTP 配置 */
export interface MailConfig {
  host: string;
  port: number;
  secure: boolean;
  user: string;
  pass: string;
  from: string;
}

/** 工作台展示用的配置（不返回密码） */
export interface MailConfigView {
  /** 是否可以发信（host / user / pass 齐全） */
  configured: boolean;
  /** 配置来源：工作台保存 / 环境变量 / 未配置 */
  source: "studio" | "env" | "none";
  host: string;
  port: number;
  secure: boolean;
  user: string;
  from: string;
  /** 是否已保存密码 */
  hasPassword: boolean;
}

/** 数据库中保存配置的键 */
const MAIL_META_KEYS = {
  host: "mail_host",
  port: "mail_port",
  secure: "mail_secure",
  user: "mail_user",
  pass: "mail_pass",
  from: "mail_from",
} as const;

/** 解析端口，非法时回退 465 */
function normalizePort(raw: string | null | undefined): number {
  const parsed = Number(raw ?? 465);
  return Number.isFinite(parsed) && parsed > 0 && parsed < 65536 ? parsed : 465;
}

/** 解析布尔值 */
function normalizeSecure(raw: string | null | undefined, port: number): boolean {
  if (raw === undefined || raw === null || raw === "") return port === 465;
  return raw === "true";
}

/** 环境变量配置（缺少关键项返回 null） */
function readEnvConfig(): MailConfig | null {
  const host = process.env.SMTP_HOST?.trim();
  const user = process.env.SMTP_USER?.trim();
  const pass = process.env.SMTP_PASS;
  if (!host || !user || !pass) return null;
  const port = normalizePort(process.env.SMTP_PORT);
  return {
    host,
    port,
    secure: normalizeSecure(process.env.SMTP_SECURE, port),
    user,
    pass,
    from: process.env.SMTP_FROM?.trim() || user,
  };
}

/** 读取数据库中的配置原始值 */
async function readDbConfig(): Promise<Record<string, string>> {
  const entries = await Promise.all(
    Object.entries(MAIL_META_KEYS).map(
      async ([key, metaKey]) => [key, (await readAppMeta(metaKey)) ?? ""] as const
    )
  );
  return Object.fromEntries(entries);
}

/** 将原始值组装成配置，缺关键项返回 null */
function buildConfig(raw: Record<string, string>): MailConfig | null {
  const host = raw.host?.trim();
  const user = raw.user?.trim();
  const pass = raw.pass;
  if (!host || !user || !pass) return null;
  const port = normalizePort(raw.port);
  return {
    host,
    port,
    secure: normalizeSecure(raw.secure, port),
    user,
    pass,
    from: raw.from?.trim() || user,
  };
}

/** 读取当前生效的配置（数据库优先，其次环境变量） */
export async function loadMailConfig(): Promise<MailConfig | null> {
  const dbRaw = await readDbConfig();
  // 数据库里只要保存过主机地址，就以数据库配置为准
  if (dbRaw.host || dbRaw.user || dbRaw.pass) return buildConfig(dbRaw);
  return readEnvConfig();
}

/** 工作台展示用的配置状态 */
export async function getMailConfigView(): Promise<MailConfigView> {
  const dbRaw = await readDbConfig();
  if (dbRaw.host || dbRaw.user || dbRaw.pass) {
    const config = buildConfig(dbRaw);
    const port = normalizePort(dbRaw.port);
    return {
      configured: Boolean(config),
      source: "studio",
      host: dbRaw.host ?? "",
      port,
      secure: normalizeSecure(dbRaw.secure, port),
      user: dbRaw.user ?? "",
      from: dbRaw.from || dbRaw.user || "",
      hasPassword: Boolean(dbRaw.pass),
    };
  }

  const env = readEnvConfig();
  if (env) {
    return {
      configured: true,
      source: "env",
      host: env.host,
      port: env.port,
      secure: env.secure,
      user: env.user,
      from: env.from,
      hasPassword: true,
    };
  }

  const port = normalizePort(process.env.SMTP_PORT);
  return {
    configured: false,
    source: "none",
    host: process.env.SMTP_HOST ?? "",
    port,
    secure: normalizeSecure(process.env.SMTP_SECURE, port),
    user: process.env.SMTP_USER ?? "",
    from: process.env.SMTP_FROM ?? "",
    hasPassword: Boolean(process.env.SMTP_PASS),
  };
}

/** 保存配置到数据库；pass 为空表示沿用当前生效配置里的密码 */
export async function saveMailConfig(input: {
  host: string;
  port: number;
  secure: boolean;
  user: string;
  pass?: string;
  from?: string;
}): Promise<void> {
  let pass = input.pass?.trim() ?? "";
  // 留空时沿用现有密码（可能来自数据库，也可能来自环境变量）
  if (!pass) pass = (await loadMailConfig())?.pass ?? "";

  const entries: Record<string, string> = {
    [MAIL_META_KEYS.host]: input.host.trim(),
    [MAIL_META_KEYS.port]: String(input.port),
    [MAIL_META_KEYS.secure]: input.secure ? "true" : "false",
    [MAIL_META_KEYS.user]: input.user.trim(),
    [MAIL_META_KEYS.from]: (input.from ?? "").trim(),
  };
  if (pass) entries[MAIL_META_KEYS.pass] = pass;
  await writeAppMetaBatch(entries);
}

/** 创建 SMTP 连接 */
function createTransporter(config: MailConfig) {
  return nodemailer.createTransport({
    host: config.host,
    port: config.port,
    secure: config.secure,
    auth: { user: config.user, pass: config.pass },
  });
}

/** 校验 SMTP 连接与登录是否可用 */
export async function verifyMailConnection(): Promise<{
  ok: boolean;
  error?: string;
}> {
  const config = await loadMailConfig();
  if (!config) return { ok: false, error: "尚未配置 SMTP" };
  try {
    await createTransporter(config).verify();
    return { ok: true };
  } catch (error) {
    return { ok: false, error: errorMessage(error) };
  }
}

/** 提取错误信息 */
function errorMessage(error: unknown): string {
  if (error instanceof Error) return error.message;
  return String(error);
}

/** 发送一封邮件并记录日志，返回发送结果 */
async function sendMail(message: {
  to: string;
  subject: string;
  text: string;
  html: string;
}): Promise<{ ok: boolean; error?: string }> {
  const config = await loadMailConfig();
  if (!config) {
    console.warn("[mail] 未配置 SMTP，跳过发信");
    return { ok: false, error: "尚未配置 SMTP" };
  }

  try {
    await createTransporter(config).sendMail({
      from: config.from,
      to: message.to,
      subject: message.subject,
      text: message.text,
      html: message.html,
    });
    await appendMailLog({
      id: generateId(),
      toEmail: message.to,
      subject: message.subject,
      status: "sent",
      createdAt: new Date().toISOString(),
    });
    return { ok: true };
  } catch (error) {
    const reason = errorMessage(error);
    console.error("[mail] 邮件发送失败", reason);
    await appendMailLog({
      id: generateId(),
      toEmail: message.to,
      subject: message.subject,
      status: "failed",
      error: reason,
      createdAt: new Date().toISOString(),
    });
    return { ok: false, error: reason };
  }
}

/** 发送一封测试邮件，验证配置是否可用 */
export async function sendTestMail(to: string): Promise<{
  ok: boolean;
  error?: string;
}> {
  return sendMail({
    to,
    subject: "Moon 博客邮箱设置测试",
    text: "这是一封测试邮件，收到即表示评论回复通知配置可用。",
    html: `
      <div style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;line-height:1.7;color:#1f1f1f">
        <p>这是一封测试邮件，收到即表示评论回复通知配置可用。</p>
        <p style="font-size:12px;color:#999">本邮件由博客工作台自动发送，无需直接回复。</p>
      </div>
    `,
  });
}

/** 回复通知所需信息 */
export interface ReplyNotification {
  /** 收件人邮箱 */
  to: string;
  /** 收件人昵称 */
  toNickname: string;
  /** 回复者昵称 */
  replierNickname: string;
  /** 回复者是否为博主 */
  isAuthorReply: boolean;
  /** 文章标题 */
  articleTitle: string;
  /** 文章地址（带 #comments 锚点） */
  articleUrl: string;
  /** 回复内容 */
  replyContent: string;
  /** 被回复的原始评论内容 */
  originalContent: string;
}

/** HTML 转义，避免评论内容破坏邮件模板 */
function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/** 发送「你的评论被回复」通知，返回是否发送成功 */
export async function sendReplyNotification(
  notification: ReplyNotification
): Promise<boolean> {
  if (!notification.to) return false;

  const replierLabel = notification.isAuthorReply
    ? "博主"
    : notification.replierNickname;
  const subject = `「${notification.articleTitle}」${replierLabel}回复了你的评论`;

  const text = [
    `${notification.toNickname}，你好：`,
    "",
    `${replierLabel}回复了你在《${notification.articleTitle}》下的评论。`,
    "",
    `你的评论：${notification.originalContent}`,
    `回复内容：${notification.replyContent}`,
    "",
    `查看完整对话：${notification.articleUrl}`,
    "",
    "—— 本邮件由博客评论系统自动发送，无需直接回复。",
  ].join("\n");

  const html = `
    <div style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;line-height:1.7;color:#1f1f1f">
      <p>${escapeHtml(notification.toNickname)}，你好：</p>
      <p>${escapeHtml(replierLabel)}回复了你在《${escapeHtml(notification.articleTitle)}》下的评论。</p>
      <blockquote style="margin:12px 0;padding:8px 12px;border-left:3px solid #d4d4d4;color:#666">
        ${escapeHtml(notification.originalContent)}
      </blockquote>
      <p style="margin:12px 0;padding:12px;background:#f6f6f4">${escapeHtml(notification.replyContent)}</p>
      <p><a href="${escapeHtml(notification.articleUrl)}">查看完整对话</a></p>
      <p style="font-size:12px;color:#999">本邮件由博客评论系统自动发送，无需直接回复。</p>
    </div>
  `;

  const result = await sendMail({
    to: notification.to,
    subject,
    text,
    html,
  });
  return result.ok;
}
