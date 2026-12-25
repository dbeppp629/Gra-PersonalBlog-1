import { useEffect, useRef, useState } from "react";
import { ArrowRight, ChevronDown, Mail, RefreshCw } from "lucide-react";
import { isValidEmail } from "@/lib/utils";
import type { PendingClaim } from "@/lib/server/mail-claim";

const deliveryText = {
  queued: "验证码正在发送，请稍候。",
  retrying: "邮件暂时未发出，系统会自动重试。",
  accepted: "发信服务器已接收邮件。请查看收件箱和垃圾邮件，输入最新的验证码。",
  failed: "邮件发送失败，请稍后重新获取。",
};

type Props = {
  profile: {
    email: string;
    nickname: string;
    claim: PendingClaim | null;
    mail: boolean;
    confirmed: boolean;
    verifiedOnly: boolean;
  };
  onSuccess: (message: string) => Promise<void>;
};

type Action = "login" | "request" | "verify";

export function GuestAccess({profile, onSuccess}: Props) {
  const {claim: initialClaim, confirmed} = profile;
  const showLogin = !profile.nickname.trim() || !isValidEmail(profile.email);
  const [nickname, setNickname] = useState(profile.nickname);
  const [email, setEmail] = useState(initialClaim?.email ?? profile.email);
  const [claim, setClaim] = useState(initialClaim);
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState<Action | null>(null);
  const [now, setNow] = useState(Date.now);
  const [resendAt, setResendAt] = useState(initialClaim?.resendAt ?? 0);
  const input = useRef<HTMLInputElement>(null);
  const address = email.trim().toLowerCase();
  const active = claim && claim.email === address && claim.expiresAt > now;
  const cooldown = Math.max(0, Math.ceil((resendAt - now) / 1000));

  useEffect(() => {
    if (!claim && !resendAt) return;
    const tick = () => {
      const time = Date.now();
      setNow(time);
      if (time >= resendAt) setResendAt(0);
      if (claim && time >= claim.expiresAt) {
        setClaim(null);
        setCode("");
        setError("验证码已过期，请重新获取。");
      }
    };
    const timer = window.setInterval(tick, 1000);
    return () => window.clearInterval(timer);
  }, [claim, resendAt]);

  // 仅等待发信时查询队列状态，不重复获取整个访客历史。
  useEffect(() => {
    if (busy || !claim || !["queued", "retrying"].includes(claim.status)) return;
    const controller = new AbortController();
    const check = async () => {
      try {
        const res = await fetch("/api/guest?claim=1", {cache:"no-store",signal:controller.signal});
        if (!res.ok) return;
        const data = await res.json();
        if (controller.signal.aborted) return;
        if (data.claim?.expiresAt !== claim.expiresAt) {
          setClaim(null);
          setCode("");
          setError("这次申请已失效，请重新获取验证码。");
        } else if (data.claim.status !== claim.status) {
          setClaim(data.claim);
        }
      } catch { /* 网络恢复后继续查询，仍可手动提交已收到的验证码。 */ }
    };
    const timer = window.setInterval(check, claim.status === "queued" ? 2500 : 10000);
    return () => { controller.abort(); window.clearInterval(timer); };
  }, [busy, claim]);

  async function submit(action: Action) {
    if (busy) return;
    setBusy(action);
    setError("");
    const login = action === "login";
    const verify = action === "verify";
    const name = showLogin ? nickname.trim() : "";
    try {
      const response = await fetch("/api/guest", {
        method: login ? "PUT" : "POST", headers: {"Content-Type":"application/json"},
        body: JSON.stringify({email:address, nickname:login || verify ? name : undefined, code:verify ? code : undefined}),
      });
      const data = await response.json();
      if ("claim" in data) {
        setClaim(data.claim);
        if (data.claim) setResendAt(data.claim.resendAt);
      }
      if (!response.ok) {
        setError(data.error || "操作未完成，请稍后再试。");
        if (verify) input.current?.select();
      } else if (login) {
        await onSuccess(confirmed ? "昵称已保存。" : "已在此浏览器登录。");
      } else if (verify) {
        await onSuccess("邮箱已确认，已恢复关联的访客身份。");
      } else {
        setNow(Date.now());
        setCode("");
        setEmail(address);
        requestAnimationFrame(()=>input.current?.focus());
      }
    } catch {
      setError("连接失败，请刷新页面查看当前身份。");
    } finally {
      setBusy(null);
    }
  }

  const emailField = <input id="claim-email" type="email" autoComplete="email" placeholder="邮箱（不公开）"
    required maxLength={254} value={email} readOnly={!!busy || confirmed}
    onChange={e=>{setEmail(e.target.value);setCode("");setError("")}}/>;

  return <>
    {showLogin && <form className="guest-login" onSubmit={e=>{e.preventDefault();void submit("login")}}>
      <div className="guest-login-fields">
        <label>昵称
          <input autoComplete="nickname" placeholder="你的昵称" maxLength={20} required
            value={nickname} readOnly={!!busy} onChange={e=>{setNickname(e.target.value);setError("")}}/>
        </label>
        <label>邮箱地址{emailField}</label>
        <button type="submit" disabled={!!busy || !nickname.trim() || !isValidEmail(email)}>
          {busy==="login" ? "保存中…" : confirmed ? "保存昵称" : "登录"}<ArrowRight size={19} aria-hidden/>
        </button>
      </div>
      <p>{!confirmed && profile.verifiedOnly ? "本站要求认领邮箱后才能留言。" : "本浏览器会记住你的身份，文章和分享评论区会自动沿用。"}</p>
    </form>}

    {!confirmed && <details className="guest-claim" open={!!initialClaim || profile.verifiedOnly}>
      <summary><Mail size={20} aria-hidden/>认领邮箱<ChevronDown size={20} aria-hidden/></summary>
      <form className="email-claim" onSubmit={e=>{e.preventDefault();void submit(active ? "verify" : "request")}}>
        <div className="claim-help">
          <p>认领后，换设备也能用同一邮箱找回留言和回复，还可以管理回复通知。收藏仅保存在本机。</p>
          {(profile.mail || claim) && <p>请在 15 分钟内回到本页输入六位验证码。重新发送后旧码失效。</p>}
        </div>
        {profile.mail || claim ? <>
          {!showLogin && <label htmlFor="claim-email">邮箱地址</label>}
          <div className="claim-row">
            {showLogin ? <p>{isValidEmail(email) ? "验证码将发送到上方邮箱。" : "请先填写上方邮箱，找回身份无需填写昵称。"}</p> : emailField}
            <button type={active ? "button" : "submit"} disabled={!!busy || cooldown>0 || !isValidEmail(email)}
              onClick={active ? ()=>void submit("request") : undefined}>
              {active ? <RefreshCw size={18} aria-hidden/> : <Mail size={18} aria-hidden/>}
              {busy==="request" ? "发送中…" : cooldown ? cooldown+" 秒后可重发" : active ? "重新发送" : "获取验证码"}
            </button>
          </div>
          {active && <>
            <label htmlFor="claim-code">六位验证码</label>
            <div className="claim-row">
              <input ref={input} id="claim-code" type="text" inputMode="numeric" autoComplete="one-time-code"
                placeholder="000000" pattern="[0-9]{6}" required readOnly={!!busy} aria-describedby="claim-delivery"
                value={code} onChange={e=>{setCode(e.target.value.replace(/\D/g,"").slice(0,6));setError("")}}/>
              <button type="submit" disabled={!!busy || code.length!==6 || claim.status==="failed"}>
                {busy==="verify" ? "验证中…" : "验证并认领"}<ArrowRight size={19} aria-hidden/>
              </button>
            </div>
            <p id="claim-delivery" role="status">{deliveryText[claim.status]}</p>
          </>}
        </> : <p>邮件服务暂未启用，仍可在本机查看互动。</p>}
      </form>
    </details>}
    {error && <p role="alert">{error}</p>}
  </>;
}
