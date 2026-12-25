"use client";

import { Eye, EyeOff, LoaderCircle } from "lucide-react";
import { useState } from "react";

export function ReaderEmail({ id, masked }: { id: string; masked: string }) {
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  if (!masked.includes("@")) return <>{masked}</>;

  async function toggle() {
    if (email) {
      setEmail("");
      return;
    }
    setError("");
    setBusy(true);
    try {
      const res = await fetch("/api/studio/readers/email?id=" + encodeURIComponent(id), { cache: "no-store" });
      if (res.status === 401) setError("登录已过期，请重新登录");
      else if (res.status === 404) setError("邮箱已移除，请刷新页面");
      else if (!res.ok) setError("读取失败，请重试");
      else setEmail((await res.json()).email);
    } catch {
      setError("读取失败，请重试");
    } finally {
      setBusy(false);
    }
  }

  const label = email ? "隐藏邮箱" : "查看完整邮箱";
  const Icon = busy ? LoaderCircle : email ? EyeOff : Eye;
  return (
    <>
      <span aria-live="polite">{email || masked}</span>
      <button type="button" aria-label={label} title={label} disabled={busy} onClick={toggle}
        className="ml-1 inline-grid size-8 place-items-center align-middle transition-colors hover:bg-accent hover:text-onyx focus-visible:bg-accent focus-visible:text-onyx">
        <Icon aria-hidden="true" size={17} className={busy ? "motion-safe:animate-spin" : undefined} />
      </button>
      {error && <span role="alert" className="block text-sm text-danger">{error}</span>}
    </>
  );
}
