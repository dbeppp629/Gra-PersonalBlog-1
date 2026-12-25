/**
 * 顶部导航栏 —— 月光银 banner 与月牙标志
 */
"use client";

import { Suspense, useEffect, useState, type MouseEvent } from "react";
import { flushSync } from "react-dom";

import {EditionLink, useEditionHistory} from "./edition-link";
import { usePathname } from "next/navigation";
import { useI18n } from "@/lib/i18n";
import { useTheme } from "next-themes";
import { Moon, Sun, Menu } from "lucide-react";
import { Activity } from "./activity";
import { Favorites } from "./favorites";
import { MobileSidebar } from "./mobile-sidebar";
import { LanguageSwitcher } from "./language-switcher";
import type { SidebarArticle } from "./site-sidebar";

export function SiteHeader({
  sidebarArticles,
  sidebarTags,
}: {
  /** 侧边栏数据（服务端 layout 注入，透传给移动端抽屉） */
  sidebarArticles: SidebarArticle[];
  sidebarTags: string[];
}) {
  const { t } = useI18n();
  const { resolvedTheme, setTheme } = useTheme();

  function toggleTheme(event: MouseEvent<HTMLButtonElement>) {
    const root = document.documentElement;
    if (root.hasAttribute("data-eclipse")) return;
    const next = resolvedTheme === "dark" ? "light" : "dark";
    if (!document.startViewTransition || matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setTheme(next);
      return;
    }

    // 键盘激活时没有指针坐标，从按钮中心展开。
    const rect = event.currentTarget.getBoundingClientRect();
    const x = event.detail ? event.clientX : rect.left + rect.width / 2;
    const y = event.detail ? event.clientY : rect.top + rect.height / 2;
    const radius = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));
    root.style.setProperty("--eclipse-origin", `${x}px ${y}px`);
    root.style.setProperty("--eclipse-radius", `${Math.ceil(radius)}px`);
    root.setAttribute("data-eclipse", "");
    const transition = document.startViewTransition(() => {
      flushSync(() => setTheme(next));
    });
    const cleanup = () => {
      root.removeAttribute("data-eclipse");
      root.style.removeProperty("--eclipse-origin");
      root.style.removeProperty("--eclipse-radius");
    };
    transition.ready.catch(() => {}); // 切到后台时浏览器可跳过动画。
    transition.finished.then(cleanup, cleanup);
  }
  useEditionHistory();
  const pathname = usePathname();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [compact, setCompact] = useState(false);
  useEffect(() => {
    // 固定导航高度，只在滚动越过阈值时更新阴影。
    const onScroll = () => {
      const y = window.scrollY;
      setCompact(current => y > (current ? 24 : 40));
    };
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);
  const showMobileMenu = !pathname.startsWith("/studio");

  return (
    <div className="sticky top-0 z-40">
      <header data-home-header="" data-compact={compact ? "" : undefined} className="home-header w-full">
        <div className="mx-auto flex max-w-[1320px] items-center justify-between gap-2 px-3 py-3 sm:gap-4 sm:px-5 lg:px-10">
          {/* 品牌字标 + 公开站导航 */}
          <div className="flex items-center gap-6">
            <EditionLink href="/" className="home-brand-title font-display text-2xl max-[380px]:text-lg font-black leading-none tracking-tight">
              MOON<span className="home-brand-dot" aria-hidden="true" />
            </EditionLink>
            {!pathname?.startsWith("/studio") && (
              <nav className="nav-rail hidden items-center gap-1 text-base font-black sm:flex">
                {[
                  ["/", "文章"],
                  ["/about", "关于我"],
                ].map(([href, label]) => (
                  <EditionLink
                    key={href}
                    aria-current={pathname === href ? "page" : undefined}
                    href={href}
                    className={"nav-pill" + ((pathname === href || (href === "/" && /^\/(articles|tags)\//.test(pathname))) ? " is-active" : "")}
                  >
                    <span>{label}</span>
                  </EditionLink>
                ))}
              </nav>
            )}
          </div>

          {/* 右侧操作区 */}
          <div className="header-actions flex items-center gap-2">
            <div className="flex items-center gap-1 sm:gap-2">
              {!pathname.startsWith("/studio") && <>
                <Suspense fallback={null}><Activity /></Suspense><Favorites />
                <LanguageSwitcher />
              </>}
              <button
                onClick={toggleTheme}
                data-theme-toggle
                className="header-icon transition-colors"
                aria-label={t("switchTheme")}
              >
                <span className="theme-glyph block h-full">
                  <Sun className="dark:hidden" />
                  <Moon className="hidden dark:block" />
                </span>
              </button>

              {showMobileMenu && (
                <button
                  onClick={() => setMobileMenuOpen(true)}
                  aria-expanded={mobileMenuOpen}
                  className={(pathname==="/about"?"sm:hidden":"lg:hidden")+" header-icon transition-colors"}
                  aria-label={t("openMenu")}
                >
                  <Menu/>
                </button>
              )}
            </div>
          </div>
        </div>
      </header>


      {/* 移动端侧边栏抽屉 */}
      <MobileSidebar
        open={mobileMenuOpen}
        onClose={() => setMobileMenuOpen(false)}
        articles={sidebarArticles}
        tags={sidebarTags}
        showAbout
        showHomeIntro={pathname === "/"}
      />
    </div>
  );
}
