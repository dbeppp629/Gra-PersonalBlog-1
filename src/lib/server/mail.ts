import {prepareCode} from "./mail-claim";
import {mailRules,rules} from "./interaction";
import {fillTemplate} from "../mail-template";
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
import { limited, issueLink } from "./guest";
import nodemailer from "nodemailer";
import { randomUUID } from "node:crypto";
import { getDb } from "./db";
import {
  appendMailLog,
  transaction,
  readAppMeta,
  writeAppMetaBatch,
} from "@/lib/server/store";
import { generateId } from "@/lib/utils";

/** 通知中的链接只取自明确配置的 HTTPS 站点，不使用请求头拼接。 */
export function publicMailOrigin(value: string) {
  try {
    const url = new URL(value);
    if (url.protocol !== "https:" || url.username || url.password || url.search || url.hash || url.pathname !== "/") return "";
    if (!/\.[a-z][a-z0-9-]+$/i.test(url.hostname) || /\.(localhost|local|internal|lan|invalid)$/i.test(url.hostname)) return "";
    return url.origin;
  } catch {
    return "";
  }
}

export function mailOrigin() {
  const configured = process.env.SITE_URL?.trim() || getDb().prepare("SELECT value FROM app_meta WHERE key='mail_site_url'").get()?.value;
  return publicMailOrigin(String(configured ?? ""));
}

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
  siteUrl?: string;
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
  if (input.siteUrl !== undefined) entries.mail_site_url = input.siteUrl;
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
    connectionTimeout: 15000,
    greetingTimeout: 15000,
    socketTimeout: 30000,
  });
}

/** 提取错误信息 */
function errorMessage(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error);
  if (/disconnected before secure TLS connection was established/i.test(message))
    return "与发信服务器的 TLS 连接中断，邮件尚未提交";
  return message;
}

type Message = { to: string; subject: string; text: string; html: string };
const retryMinutes = [1, 5, 30];

function temporary(error: unknown) {
  const { responseCode, code } = (error ?? {}) as { responseCode?: number; code?: string };
  if (responseCode) return responseCode >= 400 && responseCode < 500;
  return ["ECONNECTION", "ESOCKET", "ETIMEDOUT", "ECONNRESET", "ECONNREFUSED",
    "EDNS", "EAI_AGAIN", "EPIPE", "ENETUNREACH", "EHOSTUNREACH"].includes(code ?? "");
}

type Delivery = {
  ok: boolean;
  retry: boolean;
  error?: string;
  smtpCode?: number;
  messageId?: string;
};

async function deliver({to, subject, text, html}: Message, id: string = randomUUID()): Promise<Delivery> {
  const config = await loadMailConfig();
  if (!config) return { ok: false, error: "尚未配置 SMTP", retry: false };
  const domain = config.from.match(/@([a-z0-9.-]+)>?$/i)?.[1];
  // 同一任务重试时沿用标识，域名取自发件人，不使用本机主机名。
  const messageId = domain ? `<${id}@${domain}>` : undefined;
  try {
    const info = await createTransporter(config).sendMail({to, subject, text, html, from: config.from, messageId});
    const smtpCode = Number(info?.response?.match(/^\d{3}/)?.[0]) || undefined;
    if (info?.accepted?.length === 0 || info?.rejected?.length || (smtpCode && smtpCode >= 400)) {
      return { ok:false, retry:temporary({responseCode:smtpCode}), error:"SMTP 服务器未接受收件人", smtpCode, messageId };
    }
    return { ok: true, retry: false, smtpCode, messageId: info?.messageId || messageId };
  } catch (error) {
    const smtpCode = Number((error as {responseCode?:number})?.responseCode) || undefined;
    return { ok:false, error:errorMessage(error), retry:temporary(error), smtpCode, messageId };
  }
}

// 日志只记录 SMTP 接收结果，不记录正文、验证码或完整服务器回执。
async function record(message: Message, result: Delivery, error = result.error) {
  await appendMailLog({
    id: generateId(), toEmail: message.to, subject: message.subject,
    status: result.ok ? "sent" : "failed", error, createdAt: new Date().toISOString(),
    messageId: result.messageId, smtpCode: result.smtpCode,
  }).catch(() => console.error("[mail] 无法写入发送日志"));
}

export function queuedMail(){
  const now=Date.now();
  return getDb().prepare("SELECT id,dueAt,leaseUntil,attempts,json_extract(payload,'$.to') recipient,json_extract(payload,'$.claim') claim FROM mail_queue ORDER BY dueAt LIMIT 50").all().map(row=>({
    id:String(row.id),attempts:Number(row.attempts),dueAt:new Date(Number(row.dueAt)).toISOString(),
    sending:Number(row.leaseUntil)>now,kind:row.claim?"邮箱验证码":"回复通知",
    recipient:String(row.recipient).replace(/^(.).*@/,"$1***@")
  }));
}

export function retryMail(id:string){
  const now=Date.now();
  return !!getDb().prepare("UPDATE mail_queue SET dueAt=? WHERE id=? AND attempts>0 AND leaseUntil<=? AND dueAt>?").run(now,id,now,now).changes;
}

export function pendingMailCount() {
  return Number(getDb().prepare("SELECT count(*) n FROM mail_queue").get()?.n);
}

export async function processMailQueue() {
  const db = getDb();
  for (let i = 0; i < 10; i++) {
    const now = Date.now();
    if (!db.prepare("SELECT 1 FROM mail_queue WHERE dueAt<=? AND leaseUntil<=? LIMIT 1").get(now, now)) return;
    // 多进程原子领取。服务意外中断后，租约过期即可继续。
    const job = db.prepare(`UPDATE mail_queue SET leaseUntil=?, attempts=attempts+1
      WHERE id=(SELECT id FROM mail_queue WHERE dueAt<=? AND leaseUntil<=? ORDER BY dueAt LIMIT 1)
      RETURNING id,payload,attempts`).get(now + 300000, now, now) as
      { id: string; payload: string; attempts: number } | undefined;
    if (!job) return;
    const message: Message & {claim?:string;commentId?:string;parentId?:string;topic?:string} = JSON.parse(job.payload);
    let codeHash: string | undefined;
    if (message.claim) {
      const token = db.prepare("SELECT expires FROM reader_tokens WHERE digest=? AND topic IS NULL AND email=? AND expires>?")
        .get(message.claim, message.to, now);
      if (!token) {
        db.prepare("DELETE FROM mail_queue WHERE id=?").run(job.id);
        continue;
      }
      if (message.claim.startsWith("code:")) {
        const code = prepareCode(message.claim, Number(token.expires));
        codeHash = code.hash;
        message.subject = code.subject;
        message.text = code.text;
        message.html = code.html;
      }
    }
    if (message.commentId && message.topic) {
      const visible = message.topic.startsWith("share:")
        ? "SELECT 1 FROM share_comments c JOIN shares s ON s.id=c.shareId WHERE c.id=? AND c.deletedAt IS NULL AND s.deletedAt IS NULL"
        : "SELECT 1 FROM comments c JOIN articles a ON a.id=c.articleId WHERE c.id=? AND c.deletedAt IS NULL AND a.deletedAt IS NULL";
      if (!db.prepare(visible).get(message.commentId) || !db.prepare(visible).get(message.parentId ?? "") ||
        muted(message.to,message.topic,message.parentId ?? "")) {
        db.prepare("DELETE FROM mail_queue WHERE id=?").run(job.id);
        continue;
      }
    }
    const result: Delivery = job.attempts > retryMinutes.length + 1
      ? { ok: false, error: "发送中断，已达到重试上限", retry: false }
      : await deliver(message, job.id);
    const nextDelay=result.retry?retryMinutes[job.attempts-1]:undefined;
    const expired=message.claim && nextDelay && !db.prepare("SELECT 1 FROM reader_tokens WHERE digest=? AND expires>?").get(message.claim,Date.now()+nextDelay*60000);
    const delay=expired?undefined:nextDelay;
    transaction(() => {
      if (delay) {
        db.prepare("UPDATE mail_queue SET dueAt=?,leaseUntil=0 WHERE id=? AND attempts=?")
          .run(Date.now() + delay * 60000, job.id, job.attempts);
        return;
      }
      const removed = db.prepare("DELETE FROM mail_queue WHERE id=? AND attempts=?").run(job.id, job.attempts);
      // 正在发送的旧任务可能已被撤销、重发或被新 worker 领取。
      if (removed.changes && result.ok && codeHash && message.claim) {
        db.prepare("UPDATE reader_tokens SET codeHash=? WHERE digest=? AND expires>?")
          .run(codeHash, message.claim, Date.now());
      }
    });
    // 部分 SMTP 错误会回显邮件内容，避免把验证码写进失败日志。
    const detail = codeHash ? result.error?.replace(/\d{6,}/g, "******") : result.error;
    await record(message, result, result.ok ? undefined :
      `第 ${job.attempts} 次 · ${detail} · ${delay ? delay + " 分钟后重试" : "停止重试"}`);
  }
}

export function startMailWorker() {
  const state = globalThis as typeof globalThis & { moonMailTimer?: NodeJS.Timeout };
  if (state.moonMailTimer) clearInterval(state.moonMailTimer);
  let running = false;
  state.moonMailTimer = setInterval(async () => {
    if (running) return;
    running = true;
    try { await processMailQueue(); }
    catch { console.error("[mail] 邮件队列处理异常"); }
    finally { running = false; }
  }, 5000);
  state.moonMailTimer.unref();
}

/** 发送一封测试邮件，验证配置是否可用 */
export async function sendTestMail(to: string): Promise<{
  ok: boolean;
  error?: string;
}> {
  const message = {
    to,
    subject: "Moon 博客邮箱设置测试",
    text: "这是 MOON 博客发出的测试邮件。收到这封邮件表示此邮箱能接收本次测试。",
    html: `
      <div style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;line-height:1.7;color:#1f1f1f">
        <p>这是 MOON 博客发出的测试邮件。收到这封邮件表示此邮箱能接收本次测试。</p>
        <p style="font-size:12px;color:#999">本邮件由博客工作台自动发送，无需直接回复。</p>
      </div>
    `,
  };
  const result = await deliver(message);
  await record(message, result);
  return result;
}

/** 回复通知所需信息 */
export interface ReplyNotification {
  commentId?:string; parentId?:string; topic?:string;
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

/** 持久化回复通知，返回是否已入队 */
function muted(email:string,topic:string,parent:string) {
  const db = getDb();
  return db.prepare("SELECT 1 FROM notification_mutes WHERE email=? AND topic IN (?,'*')").get(email.toLowerCase(),topic) ||
    db.prepare("SELECT 1 FROM comment_options WHERE id=? AND (notify=0 OR withdrawn=1)").get(parent);
}

export async function sendReplyNotification(
  notification: ReplyNotification
): Promise<boolean> {
  if (!notification.to) return false;

  const { commentId, parentId, topic } = notification;
  if (topic && muted(notification.to,topic,parentId ?? "")) return false;
  const replierLabel = notification.isAuthorReply
    ? "博主"
    : notification.replierNickname;
  const config=mailRules();
  if(notification.isAuthorReply?!config.author:!config.guest)return false;
  const values={标题:notification.articleTitle,昵称:notification.toNickname,回复者:replierLabel,原评论:notification.originalContent,回复内容:notification.replyContent};
  const subject = config.subject?fillTemplate(config.subject,values).replace(/[\r\n]+/g," ").slice(0,250):`「${notification.articleTitle}」${replierLabel}回复了你的评论`;

  const body = config.body ? fillTemplate(config.body, values) : [
    `${notification.toNickname}，你好！`,
    `${replierLabel}回复了你在《${notification.articleTitle}》下的评论。`,
    `你的评论：${notification.originalContent}`,
    `回复内容：${notification.replyContent}`,
  ].join("\n\n");
  let text = body;
  let html = '<div style="max-width:560px;margin:auto;color:#0d0d12;font:16px/1.7 sans-serif">' +
    '<strong style="font:900 24px Georgia">MOON</strong><p>' + escapeHtml(body).replace(/\r?\n/g, "<br>") + "</p>";
  try {
    if (!await loadMailConfig()) return false;
    if (limited("mail:"+notification.to.toLowerCase(),10,3600000)) return false;
    const articleUrl = notification.articleUrl;
    const origin = articleUrl && publicMailOrigin(new URL(articleUrl).origin);
    if (origin) {
      text += "\n\n查看完整对话：" + articleUrl;
      html += '<p><a href="' + escapeHtml(articleUrl) + '">查看完整对话</a></p>';
      if (topic) {
        const url = origin + "/guest?mute=1#" + issueLink(notification.to.toLowerCase(), null, topic);
        text += "\n关闭这篇内容的通知 " + url;
        html += '<a href="' + escapeHtml(url) + '">关闭这篇内容的通知</a>';
      }
    } else {
      const hint = "如需查看对话或管理回复通知，请打开博客的「我的互动」。";
      text += "\n\n" + hint;
      html += "<p>" + hint + "</p>";
    }
    html += "</div>";
    const payload = JSON.stringify({ to: notification.to, subject, text, html,commentId,parentId,topic });
    getDb().prepare("INSERT INTO mail_queue(id,payload,dueAt) VALUES(?,?,?)")
      .run(randomUUID(), payload, Date.now()+(commentId ? rules().seconds*1000+1000 : 0));
    return true;
  } catch {
    console.error("[mail] 回复通知入队失败");
    return false;
  }
}
