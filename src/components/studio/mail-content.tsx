/**
 * 邮箱设置页（Client Component）
 *
 * - 查看 / 修改 SMTP 配置（保存到数据库，优先于 .env.local）
 * - 发送测试邮件验证配置
 * - 展示近 7 天SMTP 接收 / 失败数量与最近发送日志
 */
"use client";

import { useInitialLoad } from "./use-initial-load";

import {useRouter} from "next/navigation";
import { useCallback, useState } from "react";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { formatTime } from "@/lib/utils";
import { StudioHeading } from "./studio-heading";
import {
  AlertTriangle,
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
  messageId?: string;
  smtpCode?: number;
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
  pending: number;
  origin:string;
  originFromEnv:boolean;
  queue:{id:string;recipient:string;kind:string;dueAt:string;attempts:number;sending:boolean}[];
  config: MailConfigView;
  stats: MailStats;
  logs: MailLogEntry[];
}

/** 表单状态 */
interface MailForm {
  siteUrl: string;
  host: string;
  port: string;
  secure: boolean;
  user: string;
  pass: string;
  from: string;
}


export function MailContent({children}:{children:React.ReactNode}) {
  const router=useRouter();
  const [cancelId,setCancelId]=useState("");
  const [refreshing,setRefreshing]=useState(false);
  const [recipient,setRecipient]=useState("");
  const [status,setStatus]=useState("");
  const [days,setDays]=useState("");
  const [data, setData] = useState<MailData | null>(null);
  const [loadError, setLoadError] = useState("");
  const [notice, setNotice] = useState("");
  const [actionError, setActionError] = useState("");
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [form, setForm] = useState<MailForm>({
    siteUrl: "",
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
  const load = useCallback(async (query = "", syncConfig = true) => {
    try {
      const res = await fetch("/api/studio/mail"+query, { cache: "no-store" });
      const body = await res.json().catch(() => null);
      if (!res.ok) {
        setLoadError(body?.error ?? "加载失败，请稍后重试");
        return;
      }
      const next = body as MailData;
      setData(next);
      if(syncConfig)setForm({
        siteUrl: next.origin,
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

  useInitialLoad(load);
  const filters="?"+new URLSearchParams({recipient,status,days});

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
          siteUrl: form.siteUrl.trim(),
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
      await load(filters);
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
        await load(filters,false);
        return;
      }
      setNotice("SMTP 已接收测试邮件，请检查收件箱和垃圾邮件。");
      await load(filters,false);
    } catch {
      setActionError("网络错误，请稍后重试");
    } finally {
      setTesting(false);
    }
  };

  if (!data) {
    return <div>
      <StudioHeading title="邮件中心"/>
      {loadError ? <p role="alert">{loadError} <button className="ui-text-action font-bold" onClick={()=>void load()}>重试</button></p>
        : <p role="status">正在加载…</p>}
    </div>;
  }

  const { config, stats, logs } = data;
  const busy=saving||testing||refreshing;
  const dirty=form.siteUrl!==data.origin || !!form.pass || form.host!==config.host || form.user!==config.user ||
    form.port!==String(config.port) || form.secure!==config.secure || form.from!==config.from;
  async function refreshQueue(id?:string,cancel=false,reset=false){
    if(busy)return;
    setRefreshing(true);
    setCancelId("");
    if(reset){setRecipient("");setDays("");setStatus("")}
    try{
      setActionError("");
      if(id){
        const result=await fetch("/api/studio/mail",{method:"PATCH",body:JSON.stringify({id,cancel})});
        if(!result.ok)setActionError("队列已变化，请刷新后重试");
      }
      await load(reset?"":filters,false);
      if(!id || cancel)router.refresh();
    }catch{setActionError("无法刷新邮件，请重试")}
    finally{setRefreshing(false)}
  }

  return (
    <div className="pb-16">
      <StudioHeading title="邮件中心">
        <span
          className={`shrink-0 px-4 py-2 text-sm font-black ${
            config.configured
              ? "bg-[var(--color-accent)] text-[var(--color-onyx)]"
              : "bg-[var(--color-primary)] text-primary-contrast"
          }`}
        >
          {!config.configured?"未配置":"SMTP 已配置"}
        </span>
      </StudioHeading>
      <ConfirmDialog open={!!cancelId} title="取消发送？" description="取消认领邮件后，本次验证码申请也会失效。"
        confirmText="取消发送" cancelText="保留邮件" onCancel={()=>setCancelId("")} onConfirm={()=>void refreshQueue(cancelId,true)}/>
      {loadError && <p role="alert">{loadError} <button className="ui-text-action" onClick={()=>void refreshQueue()}>重试</button></p>}

      {notice && (
        <p className="mb-4 text-base font-bold text-[var(--color-primary)]" role="status">
          {notice}
        </p>
      )}
      {actionError && (
        <p className="mb-4 text-base font-bold text-[var(--color-danger)]" role="alert">
          {actionError}
        </p>
      )}
      {!config.configured && (
        <p className="mb-4 flex items-start gap-2 text-base font-bold text-[var(--color-danger)]">
          <AlertTriangle className="mt-1 w-4 h-4 shrink-0" />
          尚未完成配置，评论被回复时不会发送通知邮件。
        </p>
      )}
      {config.configured && !data.origin && <p className="mb-5 border-l-4 border-ink pl-3 text-sm font-bold">邮箱验证码可正常申请。{data.originFromEnv ? "SITE_URL 不是有效的公开 HTTPS 根地址。" : "暂未配置博客公开地址。"}回复邮件仅展示文字，不附对话和退订链接。</p>}
      {stats.failed > 0 && (
        <p className="mb-4 flex items-start gap-2 text-base font-bold text-[var(--color-danger)]">
          <AlertTriangle className="mt-1 w-4 h-4 shrink-0" />
          近 7 天有 {stats.failed} 次发送尝试失败，请检查配置或查看下方失败原因。
        </p>
      )}

      {/* 发送统计 */}
      <section className="rounded-2xl bg-[var(--color-onyx)] text-mist p-6 sm:p-8 mb-6">
        <div className="flex items-center gap-3 mb-6">
          <Mail className="w-6 h-6 text-[var(--color-accent)]" />
          <h2 className="font-display text-3xl font-black">发送概览</h2>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-6">
          {[
            { label: "近 7 天已接收", value: stats.sent },
            { label: "近 7 天失败", value: stats.failed },
            { label: "累计已接收", value: stats.sentTotal },
            { label: "累计失败", value: stats.failedTotal },
          ].map((item) => (
            <div key={item.label}>
              <div className="font-display text-7xl font-black leading-none text-[var(--color-accent)]">{item.value}</div>
              <div className="mt-3 text-base font-bold text-mist/80">
                {item.label}
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* SMTP 配置 */}
      {children}
      <details className="rule-sheet smtp-settings" open={!config.configured || undefined}>
        <summary>SMTP 配置<small>{config.configured?"已配置 · "+config.host:"待配置"}</small></summary>
        <p className="my-5 text-sm text-ink-soft">
          保存后立即生效，无需重启服务。密码保存在本地数据库中，不会回显。
        </p>

        <form onSubmit={handleSave} onChange={()=>setSaveFeedback(null)}>
          <fieldset disabled={busy} className="min-w-0 space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="mail-host" className="block text-sm font-black mb-2">
                SMTP 服务器
              </label>
              <input
                id="mail-host"
                type="text"
                value={form.host}
                onChange={(event) => setForm({ ...form, host: event.target.value })}
                placeholder="smtp.163.com"
                required
                className="ui-field"
              />
            </div>
            <div>
              <label htmlFor="mail-port" className="block text-sm font-black mb-2">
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
                className="ui-field"
              />
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="mail-user" className="block text-sm font-black mb-2">
                账号
              </label>
              <input
                id="mail-user"
                type="text"
                value={form.user}
                onChange={(event) => setForm({ ...form, user: event.target.value })}
                placeholder="your@163.com"
                required
                className="ui-field"
              />
            </div>
            <div>
              <label htmlFor="mail-pass" className="block text-sm font-black mb-2">
                密码 / 授权码
              </label>
              <input
                id="mail-pass"
                type="password"
                value={form.pass}
                onChange={(event) => setForm({ ...form, pass: event.target.value })}
                placeholder={config.hasPassword ? "已保存，留空则不修改" : "请输入授权码"}
                autoComplete="new-password"
                className="ui-field"
              />
            </div>
          </div>

          <div>
            <label htmlFor="mail-from" className="block text-sm font-black mb-2">
              发件人（可选）
            </label>
            <input
              id="mail-from"
              type="text"
              value={form.from}
              onChange={(event) => setForm({ ...form, from: event.target.value })}
              placeholder="Moon博客 <your@163.com>"
              className="ui-field"
            />
          </div>

          <div>
            <label htmlFor="mail-site" className="block text-sm font-black mb-2">博客公开地址（可选）</label>
            <input id="mail-site" type="url" className="ui-field" value={form.siteUrl}
              readOnly={data.originFromEnv} placeholder="https://blog.example.com"
              onChange={event=>setForm({...form,siteUrl:event.target.value})} />
            <p className="mt-2 text-sm">
              {data.originFromEnv ? "由 SITE_URL 环境变量管理。" : "请填写博客的 HTTPS 根地址。"}
              仅用于回复通知中的对话和退订链接，邮箱验证码不需要此地址。
            </p>
          </div>

          <label className="flex items-center gap-3 text-base font-bold">
            <input
              type="checkbox"
              checked={form.secure}
              onChange={(event) => setForm({ ...form, secure: event.target.checked })}
              className="h-5 w-5 accent-[var(--color-primary)]"
            />
            使用 SSL
          </label>

          <div className="flex flex-wrap items-center gap-3 pt-1">
            <button
              type="submit"
              disabled={saving}
              className="studio-action studio-action-primary"
            >
              {saving && <Loader2 className="w-4 h-4 animate-spin" />}
              保存配置
            </button>
            {saveFeedback && (
              <span
                role="status"
                aria-live="polite"
                className={`flex items-center gap-1 text-base font-bold ${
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
          </fieldset>
        </form>

        {/* 测试发信 */}
        <div className="mt-8 pt-6 border-t-4 border-[var(--color-accent)]">
          <label htmlFor="mail-test-to" className="block text-sm font-black mb-2">
            发送测试邮件
          </label>
          <div className="flex flex-wrap gap-2">
            <input
              id="mail-test-to"
              type="email"
              value={testTo}
              onChange={(event) => setTestTo(event.target.value)}
              placeholder="收件邮箱"
              className="ui-field sm:max-w-xs"
            />
            <button
              type="button"
              onClick={handleTest}
              disabled={busy || dirty || !config.configured || !testTo.trim()}
              className="studio-action studio-action-primary"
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
        {dirty && <p className="mt-3 text-sm">请先保存配置，再发送测试邮件。</p>}
      </details>

      {/* 最近发送记录 */}
      <section className="studio-sheet">
        <h2 className="font-display text-5xl font-black mb-3">最近发送记录 <small className="font-sans text-sm font-semibold">最多 30 条</small></h2>
        <div className="mb-6 flex flex-wrap items-center gap-5 font-bold">
          <b>发送队列 · {data.pending}</b>
          <button disabled={busy} onClick={()=>void refreshQueue()} className="studio-action">{refreshing?"刷新中…":"刷新记录"}</button>
        </div>
        <p className="mb-4 text-sm leading-relaxed">SMTP 已接收表示发信服务器接下了邮件，无法确认是否进入收件箱。若未收到，请查看垃圾邮件和发件邮箱的退信。可用 Message-ID 核对同一封邮件的发送记录。</p>
        {data.queue.map(job=><div key={job.id} className="flex flex-wrap gap-4 p-4 items-center mb-3 bg-onyx text-mist">
          <strong>{job.kind}</strong><span>{job.recipient}</span>
          <span>{job.sending?"发送中":(job.attempts?"等待重试 · ":"待发送 · ")+formatTime(job.dueAt)}</span>
          {!job.sending&&<button className="font-bold" disabled={busy} onClick={()=>setCancelId(job.id)}>取消发送</button>}
          {!!job.attempts&&!job.sending&&<button className="ml-auto font-black text-accent" disabled={busy} onClick={()=>void refreshQueue(job.id)}>立即重试</button>}
        </div>)}

        <form onSubmit={e=>{e.preventDefault();void refreshQueue()}}>
          <fieldset className="mail-filters" disabled={busy}>
          <input type="search" maxLength={254} className="ui-field" aria-label="收件人" placeholder="按收件邮箱搜索" value={recipient} onChange={e=>setRecipient(e.target.value)}/>
          <select aria-label="投递状态" value={status} onChange={e=>setStatus(e.target.value)}><option value="">全部状态</option><option value="sent">SMTP 已接收</option><option value="failed">失败</option></select>
          <select aria-label="发送时间" value={days} onChange={e=>setDays(e.target.value)}><option value="">全部时间</option>{[1,7,30].map(n=><option key={n} value={n}>近 {n} 天</option>)}</select>
          <button type="submit" className="studio-action studio-action-primary">筛选</button>
          <button type="button" className="studio-action" disabled={!recipient&&!status&&!days} onClick={()=>void refreshQueue(undefined,false,true)}>重置</button>
          </fieldset>
        </form>
        {logs.length === 0 ? (
          <p className="py-6 text-lg text-ink-soft">
            没有匹配的发送记录。
          </p>
        ) : (
          <ul className="space-y-3">
            {logs.map((log) => (
              <li key={log.id} className="p-5 bg-[color:var(--color-line)]/15">
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
                  <span
                    className={`inline-flex items-center gap-1 px-2 py-0.5 font-black ${
                      log.status === "sent"
                        ? "bg-[var(--color-accent)] text-[var(--color-onyx)]"
                        : "bg-[var(--color-primary)] text-primary-contrast"
                    }`}
                  >
                    {log.status === "sent" ? (
                      <CheckCircle2 className="w-3 h-3" />
                    ) : (
                      <AlertTriangle className="w-3 h-3" />
                    )}
                    {log.status === "sent" ? "SMTP 已接收" : "发送失败"}{log.smtpCode ? " · "+log.smtpCode : ""}
                  </span>
                  <span className="font-semibold">{log.toEmail}</span>
                  <span className="text-ink-soft">
                    {formatTime(log.createdAt)}
                  </span>
                </div>
                <p className="mt-1 text-base text-[color:var(--color-ink-soft)]/80 break-all">
                  {log.subject}
                </p>
                {log.messageId && <p className="text-xs my-2 font-mono break-all">Message-ID {log.messageId}</p>}
                {log.error && (
                  <p className="mt-1 text-sm font-bold text-[var(--color-danger)] break-all">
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
