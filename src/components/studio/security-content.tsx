/**
 * 安全设置页（Client Component）
 *
 * - 启用 / 关闭 TOTP 动态验证（二维码 + 手动密钥）
 * - 查看并重新生成一次性恢复码
 * - 管理常用登录 IP
 * - 查看最近登录事件
 */
"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  Check,
  Copy,
  KeyRound,
  Loader2,
  ShieldCheck,
  ShieldOff,
  Smartphone,
  Trash2,
} from "lucide-react";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";

interface TrustedIp {
  ip: string;
  firstSeenAt: string;
  lastSeenAt: string;
  loginCount: number;
}

interface LoginEvent {
  at: string;
  ip: string;
  method: "totp" | "recovery" | "password";
  isNewIp: boolean;
}

interface SecurityData {
  totpEnabled: boolean;
  totpBroken: boolean;
  enabledAt: string | null;
  recoveryCodesRemaining: number;
  currentIp: string;
  trustedIps: TrustedIp[];
  loginEvents: LoginEvent[];
  sessionDays: number;
}

interface SetupData {
  secret: string;
  otpauthUrl: string;
  qrDataUrl: string;
}

const inputClass =
  "w-full border border-[color:var(--color-line)] bg-transparent px-3 py-2 text-sm outline-none focus:border-[var(--color-primary)]";

/** 统一时间展示 */
function formatTime(iso: string | null): string {
  if (!iso) return "—";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleString("zh-CN", { hour12: false });
}

/** 登录方式文案 */
const METHOD_LABEL: Record<LoginEvent["method"], string> = {
  totp: "动态码",
  recovery: "恢复码",
  password: "密码",
};

export function SecurityContent() {
  const [data, setData] = useState<SecurityData | null>(null);
  const [loadError, setLoadError] = useState("");
  const [notice, setNotice] = useState("");

  /** 待启用密钥与二维码 */
  const [setup, setSetup] = useState<SetupData | null>(null);
  const [setupLoading, setSetupLoading] = useState(false);
  const [enableCode, setEnableCode] = useState("");
  const [enabling, setEnabling] = useState(false);
  const [actionError, setActionError] = useState("");

  /** 一次性展示的恢复码 */
  const [revealedCodes, setRevealedCodes] = useState<string[] | null>(null);
  const [copied, setCopied] = useState(false);

  /** 敏感操作确认（关闭动态验证 / 重新生成恢复码） */
  const [confirmAction, setConfirmAction] = useState<
    null | "disable" | "recovery"
  >(null);
  const [confirmPassword, setConfirmPassword] = useState("");
  const [confirmCode, setConfirmCode] = useState("");
  const [confirmLoading, setConfirmLoading] = useState(false);
  const [confirmError, setConfirmError] = useState("");

  /** 待移除的常用 IP */
  const [pendingRemoveIp, setPendingRemoveIp] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/studio/security", { cache: "no-store" });
      const body = await res.json().catch(() => null);
      if (!res.ok) {
        setLoadError(body?.error ?? "加载失败，请稍后重试");
        return;
      }
      setData(body as SecurityData);
      setLoadError("");
    } catch {
      setLoadError("网络错误，请刷新重试");
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  /** 开始启用：生成待激活密钥 */
  const startSetup = async () => {
    setSetupLoading(true);
    setActionError("");
    setNotice("");
    try {
      const res = await fetch("/api/studio/security/totp/setup", {
        method: "POST",
      });
      const body = await res.json().catch(() => null);
      if (!res.ok) {
        setActionError(body?.error ?? "生成二维码失败");
        return;
      }
      setSetup(body as SetupData);
      setEnableCode("");
    } catch {
      setActionError("网络错误，请稍后重试");
    } finally {
      setSetupLoading(false);
    }
  };

  /** 提交 6 位码激活 */
  const handleEnable = async (event: React.FormEvent) => {
    event.preventDefault();
    if (enabling) return;
    setEnabling(true);
    setActionError("");
    try {
      const res = await fetch("/api/studio/security/totp/enable", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code: enableCode }),
      });
      const body = await res.json().catch(() => null);
      if (!res.ok) {
        setActionError(body?.error ?? "启用失败");
        return;
      }
      setRevealedCodes(body?.recoveryCodes ?? []);
      setSetup(null);
      setEnableCode("");
      setNotice("动态验证已启用，请妥善保存恢复码");
      await load();
    } catch {
      setActionError("网络错误，请稍后重试");
    } finally {
      setEnabling(false);
    }
  };

  const openConfirm = (action: "disable" | "recovery") => {
    setConfirmAction(action);
    setConfirmPassword("");
    setConfirmCode("");
    setConfirmError("");
  };

  const closeConfirm = () => {
    if (confirmLoading) return;
    setConfirmAction(null);
    setConfirmPassword("");
    setConfirmCode("");
    setConfirmError("");
  };

  /** 关闭动态验证 / 重新生成恢复码 */
  const handleConfirm = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!confirmAction || confirmLoading) return;
    setConfirmLoading(true);
    setConfirmError("");
    try {
      const path =
        confirmAction === "disable"
          ? "/api/studio/security/totp/disable"
          : "/api/studio/security/recovery-codes";
      const res = await fetch(path, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          password: confirmPassword,
          code: confirmCode,
        }),
      });
      const body = await res.json().catch(() => null);
      if (!res.ok) {
        setConfirmError(body?.error ?? "操作失败");
        return;
      }

      if (confirmAction === "disable") {
        setSetup(null);
        setRevealedCodes(null);
        setNotice("动态验证已关闭，登录将只校验密码");
      } else {
        setRevealedCodes(body?.recoveryCodes ?? []);
        setNotice("恢复码已重新生成，旧恢复码全部作废");
      }
      setConfirmAction(null);
      setConfirmPassword("");
      setConfirmCode("");
      await load();
    } catch {
      setConfirmError("网络错误，请稍后重试");
    } finally {
      setConfirmLoading(false);
    }
  };

  /** 移除常用 IP */
  const handleRemoveIp = async () => {
    const ip = pendingRemoveIp;
    setPendingRemoveIp(null);
    if (!ip) return;
    setActionError("");
    try {
      const res = await fetch(
        `/api/studio/security/ips?ip=${encodeURIComponent(ip)}`,
        { method: "DELETE" }
      );
      const body = await res.json().catch(() => null);
      if (!res.ok) {
        setActionError(body?.error ?? "移除失败");
        return;
      }
      setNotice(`已移除常用 IP ${ip}`);
      await load();
    } catch {
      setActionError("网络错误，请稍后重试");
    }
  };

  /** 复制恢复码 */
  const copyCodes = async () => {
    if (!revealedCodes) return;
    try {
      await navigator.clipboard.writeText(revealedCodes.join("\n"));
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setActionError("复制失败，请手动记录");
    }
  };

  if (!data) {
    return (
      <div className="py-16 text-center text-sm text-[color:var(--color-ink-soft)]/60">
        {loadError || "加载安全设置…"}
      </div>
    );
  }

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
          <h1 className="text-3xl lg:text-4xl font-serif font-bold">安全设置</h1>
          <p className="mt-1 text-xs text-[color:var(--color-ink-soft)]/60">
            登录保护、恢复码与常用登录地址
          </p>
        </div>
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

      {/* 动态验证 */}
      <section className="ui-card p-5 mb-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-start gap-3 min-w-0">
            <div className="w-10 h-10 shrink-0 rounded-lg flex items-center justify-center bg-[var(--color-accent)]">
              <Smartphone className="w-5 h-5 text-[var(--color-onyx)]" />
            </div>
            <div className="min-w-0">
              <h2 className="font-bold">动态验证码</h2>
              <p className="mt-1 text-xs leading-relaxed text-[color:var(--color-ink-soft)]/70 max-w-xl">
                启用后，每次登录都需要密码 + 验证器上的 6 位动态码，
                兼容 Google Authenticator、Microsoft Authenticator 等应用。
              </p>
            </div>
          </div>
          <span
            className={`shrink-0 px-2.5 py-1 rounded-full text-[11px] font-semibold ${
              data.totpEnabled
                ? "bg-[var(--color-primary)]/10 text-[var(--color-primary)]"
                : "border border-[color:var(--color-line)] text-[color:var(--color-ink-soft)]/70"
            }`}
          >
            {data.totpBroken
              ? "密钥损坏"
              : data.totpEnabled
                ? "已启用"
                : "未启用"}
          </span>
        </div>

        {data.totpBroken && (
          <p className="mt-4 text-xs text-[var(--color-danger)]">
            数据库中的动态验证密钥无法解码，登录已被拒绝（fail closed）。
            请检查 data/moon.db 中的 studio_totp_secret。
          </p>
        )}

        {data.totpEnabled && !setup && (
          <div className="mt-5 pt-4 border-t border-[color:var(--color-line)]">
            <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-[color:var(--color-ink-soft)]/70">
              <span>启用时间：{formatTime(data.enabledAt)}</span>
              <span>剩余恢复码：{data.recoveryCodesRemaining} 个</span>
            </div>
            <div className="mt-4 flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => openConfirm("recovery")}
                className="flex items-center gap-2 px-3 py-1.5 rounded-lg border border-[color:var(--color-line)] text-xs font-semibold hover:border-[var(--color-primary)] hover:text-[var(--color-primary)] transition-colors"
              >
                <KeyRound className="w-3.5 h-3.5" />
                重新生成恢复码
              </button>
              <button
                type="button"
                onClick={() => openConfirm("disable")}
                className="flex items-center gap-2 px-3 py-1.5 rounded-lg border border-[color:var(--color-danger)]/40 text-xs font-semibold text-[var(--color-danger)] hover:bg-[var(--color-danger)]/10 transition-colors"
              >
                <ShieldOff className="w-3.5 h-3.5" />
                关闭动态验证
              </button>
            </div>
          </div>
        )}

        {!data.totpEnabled && !data.totpBroken && !setup && (
          <button
            type="button"
            onClick={startSetup}
            disabled={setupLoading}
            className="mt-5 flex items-center gap-2 px-4 py-2 rounded-lg bg-[var(--color-accent)] text-[var(--color-onyx)] text-sm font-semibold hover:bg-[var(--color-accent-dark)] transition-colors disabled:opacity-50"
          >
            {setupLoading ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <ShieldCheck className="w-4 h-4" />
            )}
            启用动态验证
          </button>
        )}

        {/* 二维码 + 密钥 */}
        {setup && (
          <div className="mt-5 pt-4 border-t border-[color:var(--color-line)]">
            <div className="flex flex-col sm:flex-row gap-5">
              {/* 二维码固定白底，保证暗色模式下也能扫描 */}
              <img
                src={setup.qrDataUrl}
                alt="动态验证二维码"
                width={176}
                height={176}
                className="w-44 h-44 shrink-0 rounded-lg bg-white p-2 border border-[color:var(--color-line)]"
              />
              <div className="min-w-0 flex-1">
                <p className="text-xs text-[color:var(--color-ink-soft)]/70">
                  用验证器扫描二维码，或手动输入密钥：
                </p>
                <code className="mt-2 block break-all text-xs font-mono bg-[var(--color-ink)]/5 px-2 py-1.5 rounded">
                  {setup.secret}
                </code>
                <p className="mt-2 text-[11px] text-[color:var(--color-ink-soft)]/50 break-all">
                  无法扫码时可在验证器中选择「手动输入」，或打开
                  <a
                    href={setup.otpauthUrl}
                    className="ml-1 underline hover:text-[var(--color-primary)]"
                  >
                    此链接
                  </a>
                  。
                </p>

                <form onSubmit={handleEnable} className="mt-4">
                  <label
                    htmlFor="enable-code"
                    className="block text-[11px] uppercase tracking-[0.2em] font-bold mb-2"
                  >
                    验证器上的 6 位动态码
                  </label>
                  <div className="flex gap-2">
                    <input
                      id="enable-code"
                      type="text"
                      value={enableCode}
                      onChange={(event) =>
                        setEnableCode(
                          event.target.value.replace(/\D/g, "").slice(0, 6)
                        )
                      }
                      placeholder="000000"
                      inputMode="numeric"
                      autoComplete="one-time-code"
                      maxLength={6}
                      className={inputClass}
                      required
                    />
                    <button
                      type="submit"
                      disabled={enabling || enableCode.length !== 6}
                      className="shrink-0 px-4 py-2 rounded-lg bg-[var(--color-accent)] text-[var(--color-onyx)] text-sm font-semibold hover:bg-[var(--color-accent-dark)] transition-colors disabled:opacity-50"
                    >
                      {enabling ? "启用中…" : "确认启用"}
                    </button>
                  </div>
                </form>

                <button
                  type="button"
                  onClick={() => {
                    setSetup(null);
                    setEnableCode("");
                    setActionError("");
                  }}
                  className="mt-3 text-xs text-[color:var(--color-ink-soft)]/60 hover:text-[var(--color-primary)] transition-colors"
                >
                  取消，稍后再设置
                </button>
              </div>
            </div>
          </div>
        )}
      </section>

      {/* 一次性恢复码 */}
      {revealedCodes && revealedCodes.length > 0 && (
        <section className="ui-card p-5 mb-6 border-[color:var(--color-primary)]/40">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="font-bold">恢复码（仅展示这一次）</h2>
            <button
              type="button"
              onClick={copyCodes}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[color:var(--color-line)] text-xs font-semibold hover:border-[var(--color-primary)] hover:text-[var(--color-primary)] transition-colors"
            >
              {copied ? (
                <Check className="w-3.5 h-3.5" />
              ) : (
                <Copy className="w-3.5 h-3.5" />
              )}
              {copied ? "已复制" : "复制全部"}
            </button>
          </div>
          <p className="mt-1 text-xs text-[color:var(--color-ink-soft)]/70">
            每枚恢复码只能使用一次。请离线保存，不要截图发到公开场合。
          </p>
          <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 gap-2">
            {revealedCodes.map((code) => (
              <code
                key={code}
                className="px-3 py-2 rounded-lg border border-[color:var(--color-line)] text-sm font-mono tracking-wider"
              >
                {code}
              </code>
            ))}
          </div>
          <button
            type="button"
            onClick={() => setRevealedCodes(null)}
            className="mt-4 text-xs text-[color:var(--color-ink-soft)]/60 hover:text-[var(--color-primary)] transition-colors"
          >
            我已保存，关闭
          </button>
        </section>
      )}

      {/* 常用登录 IP */}
      <section className="ui-card p-5 mb-6">
        <h2 className="font-bold">常用登录地址</h2>
        <p className="mt-1 text-xs text-[color:var(--color-ink-soft)]/70">
          登录成功会自动记录 IP；移除后该地址再登录会重新标记为新地址。
        </p>

        {data.trustedIps.length === 0 ? (
          <p className="mt-4 text-xs text-[color:var(--color-ink-soft)]/50">
            暂无记录。
          </p>
        ) : (
          <ul className="mt-4 divide-y divide-[color:var(--color-line)]">
            {data.trustedIps.map((item) => (
              <li
                key={item.ip}
                className="flex items-center justify-between gap-3 py-2.5"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-mono truncate">{item.ip}</span>
                    {item.ip === data.currentIp && (
                      <span className="shrink-0 px-1.5 py-0.5 rounded text-[10px] font-semibold bg-[var(--color-primary)]/10 text-[var(--color-primary)]">
                        当前
                      </span>
                    )}
                  </div>
                  <p className="mt-0.5 text-[11px] text-[color:var(--color-ink-soft)]/50">
                    最近登录 {formatTime(item.lastSeenAt)} · 共 {item.loginCount} 次
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setPendingRemoveIp(item.ip)}
                  className="shrink-0 p-1.5 rounded-lg border border-[color:var(--color-line)] text-[color:var(--color-ink-soft)]/60 hover:border-[var(--color-primary)] hover:text-[var(--color-primary)] transition-colors"
                  title="移除该 IP"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* 最近登录事件 */}
      <section className="ui-card p-5">
        <h2 className="font-bold">最近登录</h2>
        {data.loginEvents.length === 0 ? (
          <p className="mt-3 text-xs text-[color:var(--color-ink-soft)]/50">
            暂无记录。
          </p>
        ) : (
          <ul className="mt-3 divide-y divide-[color:var(--color-line)]">
            {data.loginEvents.map((event, index) => (
              <li
                key={`${event.at}-${index}`}
                className="flex flex-wrap items-center justify-between gap-2 py-2 text-xs"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <span className="font-mono truncate">{event.ip}</span>
                  {event.isNewIp && (
                    <span className="shrink-0 px-1.5 py-0.5 rounded text-[10px] font-semibold bg-[var(--color-danger)]/10 text-[var(--color-danger)]">
                      新地址
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-3 text-[color:var(--color-ink-soft)]/60">
                  <span>{METHOD_LABEL[event.method] ?? event.method}</span>
                  <span>{formatTime(event.at)}</span>
                </div>
              </li>
            ))}
          </ul>
        )}
        <p className="mt-4 text-[11px] text-[color:var(--color-ink-soft)]/50">
          「记住我」的会话有效期为 {data.sessionDays} 天，可在服务端
          STUDIO_SESSION_DAYS 中调整。
        </p>
      </section>

      {/* 敏感操作确认弹窗 */}
      {confirmAction && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-4">
          <div
            className="absolute inset-0 bg-[var(--color-onyx)]/40"
            onClick={closeConfirm}
          />
          <form
            onSubmit={handleConfirm}
            role="dialog"
            aria-modal="true"
            aria-label={
              confirmAction === "disable" ? "关闭动态验证" : "重新生成恢复码"
            }
            className="relative w-full max-w-sm rounded-lg border border-[color:var(--color-line)] bg-[var(--color-paper)] p-6 shadow-xl"
          >
            <h3 className="font-bold">
              {confirmAction === "disable" ? "关闭动态验证" : "重新生成恢复码"}
            </h3>
            <p className="mt-1 text-xs leading-relaxed text-[color:var(--color-ink-soft)]/70">
              {confirmAction === "disable"
                ? "关闭后登录只需密码，安全性会降低。请确认是本人操作。"
                : "生成后旧恢复码将全部作废，新恢复码只展示一次。"}
            </p>

            <label
              htmlFor="confirm-password"
              className="block mt-4 text-[11px] uppercase tracking-[0.2em] font-bold mb-1.5"
            >
              访问密码
            </label>
            <input
              id="confirm-password"
              type="password"
              value={confirmPassword}
              onChange={(event) => setConfirmPassword(event.target.value)}
              autoComplete="current-password"
              className={inputClass}
              required
            />

            <label
              htmlFor="confirm-code"
              className="block mt-3 text-[11px] uppercase tracking-[0.2em] font-bold mb-1.5"
            >
              动态码或恢复码
            </label>
            <input
              id="confirm-code"
              type="text"
              value={confirmCode}
              onChange={(event) => setConfirmCode(event.target.value)}
              placeholder="6 位动态码 / XXXXX-XXXXX"
              autoComplete="one-time-code"
              className={inputClass}
              required
            />

            {confirmError && (
              <p className="mt-3 text-xs text-[var(--color-danger)]" role="alert">
                {confirmError}
              </p>
            )}

            <div className="flex justify-end gap-2 mt-6">
              <button
                type="button"
                onClick={closeConfirm}
                className="px-4 py-1.5 rounded-lg border border-[color:var(--color-line)] text-sm hover:border-[var(--color-ink)] transition-colors"
              >
                取消
              </button>
              <button
                type="submit"
                disabled={confirmLoading || !confirmPassword || !confirmCode}
                className="px-4 py-1.5 rounded-lg bg-[var(--color-primary)] text-white text-sm font-semibold hover:opacity-90 transition-opacity disabled:opacity-50"
              >
                {confirmLoading ? "处理中…" : "确认"}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* 移除 IP 确认 */}
      <ConfirmDialog
        open={!!pendingRemoveIp}
        title="移除常用登录地址"
        description={
          pendingRemoveIp
            ? `确定移除 ${pendingRemoveIp}？该地址下次登录会被标记为新地址。`
            : ""
        }
        confirmText="移除"
        onCancel={() => setPendingRemoveIp(null)}
        onConfirm={handleRemoveIp}
      />
    </div>
  );
}
