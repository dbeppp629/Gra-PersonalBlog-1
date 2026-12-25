"use client";

import { useState } from "react";
import { RotateCcw } from "lucide-react";
import { aboutIntroLimit, defaultAboutIntro } from "@/lib/about-intro";
import { saveAboutIntro } from "@/app/studio/about-intro";
import { useI18n, defaultAbout } from "@/lib/i18n";
import { saveSidebarAbout, resetSidebarAbout } from "@/app/studio/sidebar-about";

const labels = { sidebar: "首页侧栏", about: "关于我" };
type Target = keyof typeof labels;

export function IntroCard({ aboutIntro }: { aboutIntro: string }) {
  const { about } = useI18n();
  const [active, setActive] = useState<Target>("sidebar");
  return (
    <section aria-label="编辑简介" className="intro-editor">
      <div role="group" aria-label="选择简介" className="intro-switch">
        {(["sidebar", "about"] as const).map(target => (
          <button key={target} type="button" aria-pressed={active === target}
            onClick={() => setActive(target)}>
            {labels[target]}
          </button>
        ))}
      </div>
      <IntroField target="sidebar" active={active} initial={about ?? defaultAbout} />
      <IntroField target="about" active={active} initial={aboutIntro} />
    </section>
  );
}

function IntroField({ target, active, initial }: { target: Target; active: Target; initial: string }) {
  const sidebar = target === "sidebar";
  const fallback = sidebar ? defaultAbout : defaultAboutIntro;
  const limit = sidebar ? 300 : aboutIntroLimit;
  const [text, setText] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");

  async function save() {
    setBusy(true);
    setStatus("");
    try {
      const value = text.trim();
      const error = sidebar
        ? await (value === fallback ? resetSidebarAbout() : saveSidebarAbout(value))
        : await saveAboutIntro(value);
      if (!error) setText(value);
      setStatus(error ?? "已保存");
    } catch {
      setStatus("保存失败，请重试");
    } finally {
      setBusy(false);
    }
  }

  if (target !== active) return null;
  return (
    <>
      <textarea
        aria-label={labels[target] + "简介"}
        rows={5}
        maxLength={limit}
        disabled={busy}
        value={text}
        onChange={e => { setText(e.target.value); setStatus(""); }}
      />
      {status && <span role="status" className="text-sm font-bold">{status}</span>}
      <div className="intro-actions">
        <button className="intro-reset" disabled={busy || text === fallback}
          onClick={() => { setText(fallback); setStatus("保存后恢复默认"); }}>
          <RotateCcw size={16} aria-hidden="true"/>恢复默认
        </button>
        <span className="font-mono text-sm"><b>{text.length}</b>/{limit}</span>
        <button className="intro-save"
          disabled={busy || !text.trim() || text.trim() === initial}
          onClick={save}>
          {busy ? "保存中…" : "保存"}
        </button>
      </div>
    </>
  );
}
