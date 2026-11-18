/**
 * 工作台登录表单（Client Component）
 *
 * 两步登录（启用动态验证后）：
 * 1. 输入密码（+ 是否记住我）
 * 2. 输入 6 位动态码，或切换为恢复码
 *
 * 服务端不暂存密码，所以第二步会把密码随动态码一起再提交一次。
 */
"use client";

import { useState } from "react";
import { ArrowLeft, KeyRound, LockKeyhole, ShieldCheck } from "lucide-react";

export function LoginForm({
  next,
  sessionDays,
}: {
  next: string;
  /** 会话有效天数（来自 STUDIO_SESSION_DAYS） */
  sessionDays: number;
}) {
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [rememberMe, setRememberMe] = useState(false);
  const [step, setStep] = useState<"password" | "totp">("password");
  const [useRecovery, setUseRecovery] = useState(false);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  /** 只允许跳回工作台内部路径，避免开放重定向 */
  const target =
    next.startsWith("/studio") && !next.startsWith("//") ? next : "/studio";

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (loading) return;

    setLoading(true);
    setError("");
    try {
      const res = await fetch("/api/studio/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          password,
          rememberMe,
          ...(step === "totp" ? { code } : {}),
        }),
      });
      const data = await res.json().catch(() => null);

      // 需要动态码时优先处理，此时可能不是 2xx
      if (data?.requiresTotp) {
        if (data?.error) {
          setError(data.error);
          setCode("");
        } else {
          setStep("totp");
        }
        setLoading(false);
        return;
      }

      if (!res.ok || data?.ok === false) {
        setError(data?.error ?? "登录失败，请重试");
        setLoading(false);
        return;
      }

      // 整页跳转，确保服务端重新读取会话 Cookie
      window.location.assign(target);
    } catch {
      setError("网络错误，请稍后重试");
      setLoading(false);
    }
  };

  /** 返回密码步骤时清空已输入的密码与动态码 */
  const backToPassword = () => {
    setStep("password");
    setUseRecovery(false);
    setCode("");
    setPassword("");
    setError("");
  };

  return (
    <div className="flex items-center justify-center py-16 lg:py-24">
      <div className="w-full max-w-sm">
        <div className="flex items-center gap-3 mb-6">
          <div className="w-11 h-11 rounded-lg flex items-center justify-center bg-[var(--color-accent)]">
            {step === "totp" ? (
              <ShieldCheck className="w-5 h-5 text-[var(--color-onyx)]" />
            ) : (
              <LockKeyhole className="w-5 h-5 text-[var(--color-onyx)]" />
            )}
          </div>
          <div>
            <h1 className="text-xl font-serif font-bold">博主工作台</h1>
            <p className="text-xs text-[color:var(--color-ink-soft)]/60">
              {step === "totp"
                ? "请输入验证器上的动态验证码"
                : "请输入访问密码后继续"}
            </p>
          </div>
        </div>

        <form
          onSubmit={handleSubmit}
          className="ui-card p-5"
        >
          {step === "password" ? (
            <>
              <label
                htmlFor="studio-password"
                className="block text-[11px] uppercase tracking-[0.2em] font-bold mb-2"
              >
                访问密码
              </label>
              <input
                id="studio-password"
                type="password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                placeholder="请输入工作台密码"
                autoComplete="current-password"
                autoFocus
                maxLength={100}
                className="w-full border border-[color:var(--color-line)] bg-transparent px-3 py-2 text-sm outline-none focus:border-[var(--color-primary)]"
                required
              />
            </>
          ) : (
            <>
              <div className="flex items-center justify-between mb-2">
                <label
                  htmlFor="studio-code"
                  className="block text-[11px] uppercase tracking-[0.2em] font-bold"
                >
                  {useRecovery ? "恢复码" : "动态验证码"}
                </label>
                <button
                  type="button"
                  onClick={() => {
                    setUseRecovery((value) => !value);
                    setCode("");
                    setError("");
                  }}
                  className="flex items-center gap-1 text-[11px] text-[color:var(--color-ink-soft)]/70 hover:text-[var(--color-primary)] transition-colors"
                >
                  <KeyRound className="w-3 h-3" />
                  {useRecovery ? "改用动态码" : "使用恢复码"}
                </button>
              </div>

              {useRecovery ? (
                <input
                  id="studio-code"
                  type="text"
                  value={code}
                  onChange={(event) => setCode(event.target.value)}
                  placeholder="XXXXX-XXXXX"
                  autoComplete="off"
                  autoFocus
                  spellCheck={false}
                  maxLength={11}
                  className="w-full border border-[color:var(--color-line)] bg-transparent px-3 py-2 text-sm outline-none focus:border-[var(--color-primary)]"
                  required
                />
              ) : (
                <input
                  id="studio-code"
                  type="text"
                  value={code}
                  onChange={(event) =>
                    setCode(event.target.value.replace(/\D/g, "").slice(0, 6))
                  }
                  placeholder="请输入 6 位动态码"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  autoFocus
                  maxLength={6}
                  className="w-full border border-[color:var(--color-line)] bg-transparent px-3 py-2 text-sm outline-none focus:border-[var(--color-primary)]"
                  required
                />
              )}

              <button
                type="button"
                onClick={backToPassword}
                className="mt-3 flex items-center gap-1 text-xs text-[color:var(--color-ink-soft)]/60 hover:text-[var(--color-primary)] transition-colors"
              >
                <ArrowLeft className="w-3 h-3" />
                返回上一步
              </button>
            </>
          )}

          <label className="mt-4 flex items-start gap-2 text-xs text-[color:var(--color-ink-soft)]/80 select-none cursor-pointer">
            <input
              type="checkbox"
              checked={rememberMe}
              onChange={(event) => setRememberMe(event.target.checked)}
              className="mt-0.5 w-3.5 h-3.5 accent-[var(--color-primary)]"
            />
            <span>
              记住我（{sessionDays} 天）
              <span className="block text-[11px] text-[color:var(--color-ink-soft)]/50">
                不勾选时关闭浏览器即退出登录
              </span>
            </span>
          </label>

          {error && (
            <p className="mt-3 text-xs text-[var(--color-danger)]" role="alert">
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={loading || (step === "password" ? !password : !code)}
            className="mt-4 w-full px-4 py-2 rounded-lg bg-[var(--color-accent)] text-[var(--color-onyx)] font-semibold hover:bg-[var(--color-accent-dark)] transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {loading
              ? "验证中…"
              : step === "password"
                ? "继续"
                : "验证并登录"}
          </button>
        </form>

        <p className="mt-4 text-xs text-[color:var(--color-ink-soft)]/50">
          博客首页仍可公开访问，工作台仅博主本人可进入。
        </p>
      </div>
    </div>
  );
}
