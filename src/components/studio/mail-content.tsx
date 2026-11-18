/**
 * 邮箱设置页（Client Component）
 *
 * - 查看 / 修改 SMTP 配置（保存到数据库，优先于 .env.local）
 * - 发送测试邮件验证配置
 * - 展示近 7 天发送成功 / 失败数量与最近发送日志
 */
"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Loader2,
  Mail,
  Send,
} from "lucide-react";

interface MailConfigView {
  configured: boolean;
  source: "studio" | "env" | "none";
  host: string;
  port: number;
  secure: boolean;
  user: string;
  from: string;
  hasPassword: boolean;
}

interface MailLogEntry {
  id: string;
  toEmail: string;
  subject: string;
  status: "sent" | "failed";
  error?: string;
  createdAt: string;
}

interface MailStats {
  sent: number;
  failed: number;
  sentTotal: number;
  failedTotal: number;
}

interface MailData {
  config: MailConfigView;
  stats: MailStats;
  logs: MailLogEntry[];
}

/** 表单状态 */
interface MailForm {
  host: string;
  port: string;
  secure: boolean;
  user: string;
  pass: string;
  from: string;
}

const inputClass =
  "w-full border border-[color:var(--color-line)] bg-transparent px-3 py-2 text-sm outline-none focus:border-[var(--color-primary)]";

/** 统一时间展示 */
function formatTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleString("zh-CN", { hour12: false });
}

export function MailContent() {
  const [data, setData] = useState<MailData | null>(null);
  const [loadError, setLoadError] = useState("");
  const [notice, setNotice] = useState("");
  const [actionError, setActionError] = useState("");
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [form, setForm] = useState<MailForm>({
    host: "",
    port: "465",
    secure: true,
    user: "",
    pass: "",
    from: "",
  });
  /** 保存按钮旁的即时反馈（成功 / 失败） */
  const [saveFeedback, setSaveFeedback] = useState<{
    ok: boolean;
    text: string;
  } | null>(null);
  const [testTo, setTestTo] = useState("");

  /** 加载配置、统计与日志 */
  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/studio/mail", { cache: "no-store" });
      const body = await res.json().catch(() => null);
      if (!res.ok) {
        setLoadError(body?.error ?? "加载失败，请稍后重试");
        return;
      }
      const next = body as MailData;
      setData(next);
      setForm({
        host: next.config.host,
        port: String(next.config.port),
        secure: next.config.secure,
        user: next.config.user,
        pass: "",
        from: next.config.from,
      });
      setTestTo((current) => current || next.config.user);
      setLoadError("");
    } catch {
      setLoadError("网络错误，请刷新重试");
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  /** 保存配置 */
  const handleSave = async (event: React.FormEvent) => {
    event.preventDefault();
    setSaving(true);
    setSaveFeedback(null);
    setNotice("");
    setActionError("");
    try {
      const res = await fetch("/api/studio/mail", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          host: form.host.trim(),
          port: Number(form.port),
          secure: form.secure,
          user: form.user.trim(),
          pass: form.pass,
          from: form.from.trim(),
        }),
      });
      const body = await res.json().catch(() => null);
      if (!res.ok) {
        setSaveFeedback({
          ok: false,
          text: body?.error ?? "保存失败，请重试",
        });
        return;
      }
      setSaveFeedback({ ok: true, text: "保存成功，可发送测试邮件确认" });
      await load();
    } catch {
      setSaveFeedback({ ok: false, text: "网络错误，请稍后重试" });
    } finally {
      setSaving(false);
    }
  };

  /** 发送测试邮件 */
  const handleTest = async () => {
    setTesting(true);
    setNotice("");
    setActionError("");
    try {
      const res = await fetch("/api/studio/mail", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ to: testTo.trim() }),
      });
      const body = await res.json().catch(() => null);
      if (!res.ok) {
        setActionError(body?.error ?? "发送失败，请检查配置");
        return;
      }
      setNotice("测试邮件已发送，请到收件箱确认（也请留意垃圾邮件）");
      await load();
    } catch {
      setActionError("网络错误，请稍后重试");
    } finally {
      setTesting(false);
    }
  };

  if (!data) {
    return (
      <div className="py-16 text-center text-sm text-[color:var(--color-ink-soft)]/60">
        {loadError || "加载邮箱设置…"}
      </div>
    );
  }

  const { config, stats, logs } = data;

  return (
    <div className="pb-16">
      {/* 顶部标题 */}
      <div className="flex flex-wrap items-center justify-between gap-4 mb-8">
        <div>
          <Link
            href="/studio"
            className="inline-flex items-center gap-1 text-xs text-[color:var(--color-ink-soft)]/60 hover:text-[var(--color-primary)] transition-colors mb-2"
          >
            <ArrowLeft className="w-3 h-3" />
            返回工作台
          </Link>
          <h1 className="text-3xl lg:text-4xl font-serif font-bold">邮箱设置</h1>
          <p className="mt-1 text-xs text-[color:var(--color-ink-soft)]/60">
            评论回复通知的 SMTP 配置与发送记录
          </p>
        </div>
        <span
          className={`shrink-0 px-2.5 py-1 rounded-full text-[11px] font-semibold ${
            config.configured
              ? "bg-[var(--color-primary)]/10 text-[var(--color-primary)]"
              : "border border-[color:var(--color-line)] text-[color:var(--color-ink-soft)]/70"
          }`}
        >
          {config.configured ? "已配置" : "未配置"}
        </span>
      </div>

      {notice && (
        <p className="mb-4 text-xs text-[var(--color-primary)]" role="status">
          {notice}
        </p>
      )}
      {actionError && (
        <p className="mb-4 text-xs text-[var(--color-danger)]" role="alert">
          {actionError}
        </p>
      )}
      {!config.configured && (
        <p className="mb-4 flex items-start gap-2 text-xs text-[var(--color-danger)]">
          <AlertTriangle className="mt-0.5 w-3.5 h-3.5 shrink-0" />
          尚未完成配置，评论被回复时不会发送通知邮件。
        </p>
      )}
      {stats.failed > 0 && (
        <p className="mb-4 flex items-start gap-2 text-xs text-[var(--color-danger)]">
          <AlertTriangle className="mt-0.5 w-3.5 h-3.5 shrink-0" />
          近 7 天有 {stats.failed} 封邮件发送失败，请检查配置或查看下方失败原因。
        </p>
      )}

      {/* 发送统计 */}
      <section className="ui-card p-5 mb-6">
        <div className="flex items-start gap-3 mb-5">
          <div className="w-10 h-10 shrink-0 rounded-lg flex items-center justify-center bg-[var(--color-accent)]">
            <Mail className="w-5 h-5 text-[var(--color-onyx)]" />
          </div>
          <div className="min-w-0">
            <h2 className="font-bold">发送概览</h2>
          </div>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
          {[
            { label: "近 7 天成功", value: stats.sent },
            { label: "近 7 天失败", value: stats.failed },
            { label: "累计成功", value: stats.sentTotal },
            { label: "累计失败", value: stats.failedTotal },
          ].map((item) => (
            <div key={item.label}>
              <div className="text-2xl font-serif font-bold">{item.value}</div>
              <div className="mt-1 text-[11px] text-[color:var(--color-ink-soft)]/60">
                {item.label}
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* SMTP 配置 */}
      <section className="ui-card p-5 mb-6">
        <h2 className="font-bold mb-1">SMTP 配置</h2>
        <p className="mb-5 text-xs text-[color:var(--color-ink-soft)]/70">
          保存后立即生效，无需重启服务。密码保存在本地数据库中，不会回显。
        </p>

        <form onSubmit={handleSave} className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="mail-host" className="block text-[11px] uppercase tracking-[0.2em] font-bold mb-2">
                SMTP 服务器
              </label>
              <input
                id="mail-host"
                type="text"
                value={form.host}
                onChange={(event) => setForm({ ...form, host: event.target.value })}
                placeholder="smtp.163.com"
                required
                className={inputClass}
              />
            </div>
            <div>
              <label htmlFor="mail-port" className="block text-[11px] uppercase tracking-[0.2em] font-bold mb-2">
                端口
              </label>
              <input
                id="mail-port"
                type="number"
                value={form.port}
                onChange={(event) => setForm({ ...form, port: event.target.value })}
                min={1}
                max={65535}
                required
                className={inputClass}
              />
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="mail-user" className="block text-[11px] uppercase tracking-[0.2em] font-bold mb-2">
                账号
              </label>
              <input
                id="mail-user"
                type="text"
                value={form.user}
                onChange={(event) => setForm({ ...form, user: event.target.value })}
                placeholder="your@163.com"
                required
                className={inputClass}
              />
            </div>
            <div>
              <label htmlFor="mail-pass" className="block text-[11px] uppercase tracking-[0.2em] font-bold mb-2">
                密码 / 授权码
              </label>
              <input
                id="mail-pass"
                type="password"
                value={form.pass}
                onChange={(event) => setForm({ ...form, pass: event.target.value })}
                placeholder={config.hasPassword ? "已保存，留空则不修改" : "请输入授权码"}
                autoComplete="new-password"
                className={inputClass}
              />
            </div>
          </div>

          <div>
            <label htmlFor="mail-from" className="block text-[11px] uppercase tracking-[0.2em] font-bold mb-2">
              发件人（可选）
            </label>
            <input
              id="mail-from"
              type="text"
              value={form.from}
              onChange={(event) => setForm({ ...form, from: event.target.value })}
              placeholder="Moon博客 <your@163.com>"
              className={inputClass}
            />
          </div>

          <label className="flex items-center gap-2 text-xs text-[color:var(--color-ink-soft)]/70">
            <input
              type="checkbox"
              checked={form.secure}
              onChange={(event) => setForm({ ...form, secure: event.target.checked })}
              className="h-3.5 w-3.5 accent-[var(--color-primary)]"
            />
            使用 SSL
          </label>

          <div className="flex flex-wrap items-center gap-3 pt-1">
            <button
              type="submit"
              disabled={saving}
              className="flex items-center gap-2 px-4 py-2 rounded-lg bg-[var(--color-accent)] text-[var(--color-onyx)] text-sm font-semibold hover:bg-[var(--color-accent-dark)] transition-colors disabled:opacity-50"
            >
              {saving && <Loader2 className="w-4 h-4 animate-spin" />}
              保存配置
            </button>
            {saveFeedback && (
              <span
                role="status"
                aria-live="polite"
                className={`flex items-center gap-1 text-xs ${
                  saveFeedback.ok
                    ? "text-[var(--color-primary)]"
                    : "text-[var(--color-danger)]"
                }`}
              >
                {saveFeedback.ok ? (
                  <CheckCircle2 className="w-3.5 h-3.5" />
                ) : (
                  <AlertTriangle className="w-3.5 h-3.5" />
                )}
                {saveFeedback.text}
              </span>
            )}
          </div>
        </form>

        {/* 测试发信 */}
        <div className="mt-5 pt-4 border-t border-[color:var(--color-line)]">
          <label htmlFor="mail-test-to" className="block text-[11px] uppercase tracking-[0.2em] font-bold mb-2">
            发送测试邮件
          </label>
          <div className="flex flex-wrap gap-2">
            <input
              id="mail-test-to"
              type="email"
              value={testTo}
              onChange={(event) => setTestTo(event.target.value)}
              placeholder="收件邮箱"
              className={`${inputClass} sm:max-w-xs`}
            />
            <button
              type="button"
              onClick={handleTest}
              disabled={testing || !testTo.trim()}
              className="flex items-center gap-2 px-4 py-2 rounded-lg border border-[color:var(--color-line)] text-sm font-semibold hover:border-[var(--color-primary)] hover:text-[var(--color-primary)] transition-colors disabled:opacity-50"
            >
              {testing ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Send className="w-4 h-4" />
              )}
              发送测试
            </button>
          </div>
        </div>
      </section>

      {/* 最近发送记录 */}
      <section className="ui-card p-5">
        <h2 className="font-bold mb-1">最近发送记录</h2>
        <p className="mb-4 text-xs text-[color:var(--color-ink-soft)]/60">
          最多展示最近 30 条，包含评论回复通知与测试邮件。
        </p>

        {logs.length === 0 ? (
          <p className="py-6 text-center text-xs text-[color:var(--color-ink-soft)]/60">
            还没有发送记录。
          </p>
        ) : (
          <ul className="divide-y divide-[color:var(--color-line)] border-t border-[color:var(--color-line)]">
            {logs.map((log) => (
              <li key={log.id} className="py-3">
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
                  <span
                    className={`inline-flex items-center gap-1 px-1.5 py-px rounded-sm font-semibold ${
                      log.status === "sent"
                        ? "bg-[var(--color-primary)]/10 text-[var(--color-primary)]"
                        : "bg-[var(--color-danger)]/10 text-[var(--color-danger)]"
                    }`}
                  >
                    {log.status === "sent" ? (
                      <CheckCircle2 className="w-3 h-3" />
                    ) : (
                      <AlertTriangle className="w-3 h-3" />
                    )}
                    {log.status === "sent" ? "成功" : "失败"}
                  </span>
                  <span className="font-semibold">{log.toEmail}</span>
                  <span className="text-[color:var(--color-ink-soft)]/60">
                    {formatTime(log.createdAt)}
                  </span>
                </div>
                <p className="mt-1 text-xs text-[color:var(--color-ink-soft)]/70 break-all">
                  {log.subject}
                </p>
                {log.error && (
                  <p className="mt-1 text-[11px] text-[var(--color-danger)] break-all">
                    {log.error}
                  </p>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
