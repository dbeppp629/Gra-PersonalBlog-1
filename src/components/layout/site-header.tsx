/**
 * 顶部导航栏 —— 杂志风亮色块 banner
 *
 * 参考 The Marginalian：
 * - 全宽亮色块（柠檬黄）做 banner 背景
 * - 黑色 logo（几何形状）+ 大标题，全大写或衬线字
 * - 操作按钮放在右下角区域，用黑色图标
 */
"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useTheme } from "next-themes";
import { Moon, Sun, Menu, MessageSquare, ShieldCheck, Mail } from "lucide-react";
import { cn } from "@/lib/utils";
import { MobileSidebar } from "./mobile-sidebar";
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
  const { theme, setTheme } = useTheme();
  const pathname = usePathname();
  const router = useRouter();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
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
    <>
      {/* 亮色块 banner —— 参考图是柠檬黄 */}
      <header className="w-full bg-[var(--color-accent)] text-[var(--color-onyx)] dark:bg-[var(--color-accent-dark)]">
        <div className="mx-auto max-w-[1120px] px-5 lg:px-10 py-6 lg:py-8">
          <div className="flex items-center justify-between gap-4">
            {/* 左侧：几何 logo + 站点标题（仅标题可点击回首页） */}
            <div className="flex items-center gap-4">
              {/* 几何 logo：月亮造型——黑色圆盘上叠一个柠檬黄小圆，形成弦月 */}
              <div className="relative w-12 h-12 lg:w-14 lg:h-14 flex-shrink-0">
                <div className="absolute inset-0 bg-[var(--color-onyx)] rounded-full" />
                {/* 黄色圆盘遮住右侧，露出左边一弯黑月亮——颜色与 banner 同步，避免深色模式色差 */}
                <div className="absolute top-0 right-0 w-8 h-8 lg:w-9 lg:h-9 bg-[var(--color-accent)] dark:bg-[var(--color-accent-dark)] rounded-full" />
                <span className="absolute inset-0 flex items-center justify-center font-black text-white text-xl lg:text-2xl -translate-x-0.5">
                  M
                </span>
              </div>

              {/* 站点标题：衬线大字（不可点击） */}
              <div className="leading-tight">
                <div className="font-serif text-2xl lg:text-3xl font-black tracking-tight text-[var(--color-onyx)]">
                  Moon<span className="text-[var(--color-primary)]">.</span>
                </div>
              </div>
            </div>

            {/* 右侧操作区：黑底反白圆形按钮（搜索已移至侧边栏内联搜索） */}
            <div className="flex items-center gap-2">
              {/* 亮暗切换：放在操作区最左侧 */}
              <button
                onClick={() => setTheme(theme === "dark" ? "light" : "dark")}
                className="p-2.5 rounded-full bg-[var(--color-onyx)] text-white hover:bg-[var(--color-primary)] transition-colors"
                aria-label="切换主题"
              >
                <Sun className={cn("w-4 h-4", theme === "dark" ? "hidden" : "block")} />
                <Moon className={cn("w-4 h-4", theme === "dark" ? "block" : "hidden")} />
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
      />
    </>
  );
}
