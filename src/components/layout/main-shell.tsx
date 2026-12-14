/**
 * 主体布局壳（Client Component）
 *
 * 常规页面：正文 + 右侧边栏（竖线分隔）
 * 工作台内只有新建文章页（/studio/editor）需要右侧菜单（搜索 / 标签 / 时间轴）；
 * 其余工作台页面（仪表盘、消息、安全设置、预览、登录）均隐藏侧边栏，正文独占全宽
 */
"use client";

import { usePathname } from "next/navigation";
import { SiteSidebar, type SidebarArticle } from "./site-sidebar";

export function MainShell({
  children,
  sidebarArticles,
  sidebarTags,
}: {
  children: React.ReactNode;
  /** 侧边栏数据（服务端 layout 注入，含用户新建文章） */
  sidebarArticles: SidebarArticle[];
  sidebarTags: string[];
}) {
  const pathname = usePathname();
  /** 工作台内仅编辑器页保留右侧菜单，其余页面一律隐藏 */
  const hideSidebar =
    ((pathname?.startsWith("/studio") ?? false) && pathname !== "/studio/editor") ||
    pathname === "/about";

  if (hideSidebar) {
    return (
      <main className="flex-1 mx-auto w-full max-w-[1320px] px-5 lg:px-10 py-10 lg:py-14">
        <div className="min-w-0"><div key={pathname} className="fx-page">{children}</div></div>
      </main>
    );
  }

  return (
    <main data-home-page={pathname === "/" ? "" : undefined} className="flex-1 mx-auto w-full max-w-[1320px] px-5 lg:px-10 py-8 lg:py-12">
      <div className="grid grid-cols-1 lg:grid-cols-[1fr_270px] gap-0 lg:gap-14">
        {/* 正文区 */}
        <div className="min-w-0">
          <div key={pathname} className="fx-page">{children}</div>
        </div>

        {/* 侧边栏（桌面端固定右侧；编辑页不展示关于区块） */}
        <aside className="hidden lg:block">
          <SiteSidebar
            articles={sidebarArticles}
            tags={sidebarTags}
            showAbout={pathname !== "/studio/editor"}
            showHomeIntro={pathname === "/"}
          />
        </aside>
      </div>
    </main>
  );
}
