/**
 * 移动端侧边栏抽屉
 */
"use client";

import { useEffect, useRef } from "react";
import { usePathname } from "next/navigation";
import { EditionLink as Link } from "./edition-link";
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
  const path=usePathname();
  const closeRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!open) return;
    const previous = document.activeElement;
    closeRef.current?.focus({ preventScroll: true });
    return () => {
      if (previous instanceof HTMLElement && previous.isConnected) previous.focus({ preventScroll: true });
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const wide = matchMedia("(min-width: 64rem)");
    const closeWide = () => { if (wide.matches) onClose(); };
    wide.addEventListener("change", closeWide);
    return () => {
      wide.removeEventListener("change", closeWide);
      document.body.style.overflow = previous;
    };
  }, [open, onClose]);

  useEffect(() => {
    if (!open) return;
    const handler = (e: KeyboardEvent) => { if (e.key === "Escape" && !document.querySelector('[aria-modal="true"]')) onClose(); };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div className="lg:hidden fixed inset-0 z-50">
      <div className="absolute inset-0 bg-[var(--color-ink)]/40" onClick={onClose} />
      <aside className="ui-drawer absolute right-0 top-0 bottom-0 w-80 max-w-[85vw] bg-[var(--color-paper)] overflow-y-auto border-l border-[color:var(--color-line)]">
        <div className="sticky top-0 z-10 flex items-center justify-between p-4 bg-[var(--color-accent)]">
          <h2 className="font-serif font-black text-lg text-[var(--color-onyx)]">菜单</h2>
          <button ref={closeRef} aria-label="关闭菜单" onClick={onClose} className="drawer-close p-2 rounded-full bg-onyx text-white">
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="p-5" onClick={e => {
          if (e.target instanceof Element && e.target.closest("a")) onClose();
        }}>
          {showAbout && <nav className="mb-6 flex gap-6 font-display text-2xl font-black sm:hidden">
            <Link href="/" onClick={onClose}>文章</Link>
            <Link href="/about" onClick={onClose}>关于我</Link>
          </nav>}
          {path!=="/about" && path!=="/guest" && <SiteSidebar
            articles={articles}
            tags={tags}
            showAbout={showAbout}
            showHomeIntro={showHomeIntro}
          />}
        </div>
      </aside>
    </div>
  );
}
