/**
 * 顶部导航栏 —— 月光银 banner 与月牙标志
 */
"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useTheme } from "next-themes";
import { Moon, Sun, Menu, MessageSquare, ShieldCheck, Mail } from "lucide-react";
import { MobileSidebar } from "./mobile-sidebar";
import { LanguageSwitcher } from "./language-switcher";
import type { SidebarArticle } from "./site-sidebar";

export function SiteHeader({
  sidebarArticles,
  sidebarTags,
  studioUnreadCount,
}: {
  /** 侧边栏数据（服务端 layout 注入，透传给移动端抽屉） */
  sidebarArticles: SidebarArticle[];
  sidebarTags: string[];
  /** 工作台消息角标：未读评论数 */
  studioUnreadCount: number;
}) {
  const { resolvedTheme, setTheme } = useTheme();
  const pathname = usePathname();
  const router = useRouter();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [compact, setCompact] = useState(false);
  useEffect(() => {
    const onScroll = () => setCompact(window.scrollY > 40);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);
  /** 工作台各页（登录页除外）展示消息、安全、邮箱入口 */
  const showStudioBar =
    Boolean(pathname?.startsWith("/studio")) &&
    !pathname?.startsWith("/studio/login");
  const showStudioMessages = showStudioBar;
  const showStudioSecurity = showStudioBar;
  const showStudioMail = showStudioBar;
  /** 移动端菜单（含文章时间轴）仅保留在新建文章页，其余工作台页面不展示 */
  const showMobileMenu =
    !pathname?.startsWith("/studio") ||
    Boolean(pathname?.startsWith("/studio/editor"));

  /** 回到工作台标签页时刷新未读角标 */
  useEffect(() => {
    if (!showStudioMessages) return;
    const onFocus = () => router.refresh();
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, [showStudioMessages, router]);

  return (
    <div className="sticky top-0 z-40">
      <header data-home-header="" data-compact={compact ? "" : undefined} className="home-header w-full">
        <div className="mx-auto flex max-w-[1320px] items-center justify-between gap-4 px-5 py-3 lg:px-10">
          {/* 品牌字标 + 公开站导航 */}
          <div className="flex items-center gap-6">
            <Link href="/" className="home-brand-title font-display text-2xl font-black leading-none tracking-tight">
              MOON<span className="home-brand-dot" aria-hidden="true" />
            </Link>
            {!pathname?.startsWith("/studio") && (
              <nav className="nav-rail hidden items-center gap-1 text-base font-black sm:flex">
                {[
                  ["/", "文章"],
                  ["/about", "关于我"],
                ].map(([href, label]) => (
                  <Link
                    key={href}
                    href={href}
                    className={"nav-pill" + (pathname === href ? " is-active" : "")}
                  >
                    {label}
                  </Link>
                ))}
              </nav>
            )}
          </div>

          {/* 右侧操作区 */}
          <div className="flex items-center gap-2">
            <div className="flex items-center gap-2">
              {!pathname?.startsWith("/studio") && <LanguageSwitcher />}
              {/* 亮暗切换：放在操作区最左侧 */}
              <button
                onClick={() => setTheme(resolvedTheme === "dark" ? "light" : "dark")}
                className="p-2 rounded-full bg-[var(--color-onyx)] text-white hover:bg-[var(--color-primary)] transition-colors"
                aria-label="切换主题"
              >
                <Sun className="w-4 h-4 dark:hidden" />
                <Moon className="hidden w-4 h-4 dark:block" />
              </button>

              {/* 工作台消息入口：紧挨深色模式切换右侧 */}
              {showStudioMessages && (
                <Link
                  href="/studio/messages"
                  className="relative p-2.5 rounded-full bg-[var(--color-onyx)] text-white hover:bg-[var(--color-primary)] transition-colors"
                  aria-label={
                    studioUnreadCount > 0
                      ? `消息（${studioUnreadCount} 条未读）`
                      : "消息"
                  }
                  title={
                    studioUnreadCount > 0
                      ? `${studioUnreadCount} 条未读消息`
                      : "消息"
                  }
                >
                  <MessageSquare className="w-4 h-4" />
                  {studioUnreadCount > 0 && (
                    <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-[var(--color-primary)] text-white text-[10px] font-bold flex items-center justify-center">
                      {studioUnreadCount > 99 ? "99+" : studioUnreadCount}
                    </span>
                  )}
                </Link>
              )}

              {/* 邮箱设置入口：紧挨安全设置左侧，仅工作台页面展示 */}
              {showStudioMail && (
                <Link
                  href="/studio/mail"
                  className="p-2.5 rounded-full bg-[var(--color-onyx)] text-white hover:bg-[var(--color-primary)] transition-colors"
                  aria-label="邮箱设置"
                  title="邮箱设置"
                >
                  <Mail className="w-4 h-4" />
                </Link>
              )}

              {/* 安全设置入口：紧挨深浅色切换右侧，仅工作台页面展示 */}
              {showStudioSecurity && (
                <Link
                  href="/studio/security"
                  className="p-2.5 rounded-full bg-[var(--color-onyx)] text-white hover:bg-[var(--color-primary)] transition-colors"
                  aria-label="安全设置"
                  title="安全设置"
                >
                  <ShieldCheck className="w-4 h-4" />
                </Link>
              )}

              {showMobileMenu && (
                <button
                  onClick={() => setMobileMenuOpen(true)}
                  className="lg:hidden p-2.5 rounded-full bg-[var(--color-onyx)] text-white"
                  aria-label="打开菜单"
                >
                  <Menu className="w-4 h-4" />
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
        showAbout={pathname !== "/studio/editor"}
        showHomeIntro={pathname === "/"}
      />
    </div>
  );
}
