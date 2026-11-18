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
  /** 工作台内仅编辑器页保留右侧菜单，其余页面一律隐藏；星图页也隐藏 */
  const hideSidebar =
    pathname === "/stars" ||
    ((pathname?.startsWith("/studio") ?? false) &&
      pathname !== "/studio/editor");

  if (hideSidebar) {
    return (
      <main className="flex-1 mx-auto w-full max-w-[1120px] px-5 lg:px-10 py-10 lg:py-14">
        <div className="min-w-0">{children}</div>
      </main>
    );
  }

  return (
    <main className="flex-1 mx-auto w-full max-w-[1120px] px-5 lg:px-10 py-10 lg:py-14">
      <div className="grid grid-cols-1 lg:grid-cols-[1fr_260px] gap-0 lg:gap-12">
        {/* 正文区 */}
        <div className="min-w-0 lg:pr-10 lg:border-r lg:border-[color:var(--color-line)]">
          {children}
        </div>

        {/* 侧边栏（桌面端固定右侧；编辑页不展示关于区块） */}
        <aside className="hidden lg:block">
          <SiteSidebar
            articles={sidebarArticles}
            tags={sidebarTags}
            showAbout={pathname !== "/studio/editor"}
          />
        </aside>
      </div>
    </main>
  );
}
