/**
 * 移动端侧边栏抽屉
 */
"use client";

import { useEffect } from "react";
import { X } from "lucide-react";
import { SiteSidebar, type SidebarArticle } from "./site-sidebar";

export function MobileSidebar({
  open,
  onClose,
  articles,
  tags,
  showAbout = true,
  showHomeIntro = false,
}: {
  open: boolean;
  onClose: () => void;
  /** 侧边栏数据（由服务端 layout 经 Header 注入） */
  articles: SidebarArticle[];
  tags: string[];
  /** 是否展示“关于”区块（编辑页隐藏） */
  showAbout?: boolean;
  showHomeIntro?: boolean;
}) {
  useEffect(() => {
    if (open) document.body.style.overflow = "hidden";
    else document.body.style.overflow = "";
    return () => { document.body.style.overflow = ""; };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const handler = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div className="lg:hidden fixed inset-0 z-50">
      <div className="absolute inset-0 bg-[var(--color-ink)]/40" onClick={onClose} />
      <aside className="absolute right-0 top-0 bottom-0 w-80 max-w-[85vw] bg-[var(--color-paper)] overflow-y-auto border-l border-[color:var(--color-line)]">
        <div className="sticky top-0 z-10 flex items-center justify-between p-4 bg-[var(--color-accent)]">
          <h2 className="font-serif font-black text-lg text-[var(--color-onyx)]">菜单</h2>
          <button onClick={onClose} className="p-2 rounded-full bg-[var(--color-ink)] text-white">
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="p-5">
          <SiteSidebar
            articles={articles}
            tags={tags}
            showAbout={showAbout}
            showHomeIntro={showHomeIntro}
          />
        </div>
      </aside>
    </div>
  );
}
