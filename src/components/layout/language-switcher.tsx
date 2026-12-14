/** 语言切换：地球图标按钮 + 下拉语言列表 */
"use client";

import { useEffect, useRef, useState } from "react";
import { Check, Globe } from "lucide-react";
import { LANGUAGES } from "@/lib/i18n-languages";
import { useI18n } from "@/lib/i18n";

export function LanguageSwitcher() {
  const { lang, setLang, t } = useI18n();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="p-2.5 rounded-full bg-[var(--color-onyx)] text-white hover:bg-[var(--color-primary)] transition-colors"
        aria-label={t("language")}
        aria-haspopup="listbox"
        aria-expanded={open}
        title={t("language")}
      >
        <Globe className="w-4 h-4" />
      </button>
      {open && (
        <ul
          role="listbox"
          className="absolute right-0 top-full mt-2 z-50 min-w-[9rem] rounded-2xl bg-[var(--color-paper)] py-1 text-sm text-[color:var(--color-ink)] shadow-xl"
        >
          {LANGUAGES.map((l) => (
            <li key={l.code} role="option" aria-selected={l.code === lang}>
              <button
                type="button"
                onClick={() => {
                  setLang(l.code);
                  setOpen(false);
                }}
                className="flex w-full items-center justify-between gap-3 px-3 py-2 text-left hover:bg-[color:var(--color-line)]/25"
              >
                {l.label}
                {l.code === lang && (
                  <Check className="w-3.5 h-3.5 text-[var(--color-primary)]" />
                )}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
