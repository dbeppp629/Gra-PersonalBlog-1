/**
 * 主体布局壳（Client Component）
 *
 * 常规页面：正文 + 右侧边栏（竖线分隔）
 * 工作台全宽展示，文章侧栏仅用于前台。
 */
"use client";

import { usePathname } from "next/navigation";
import { SiteHeader } from "./site-header";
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
  const hideSidebar =
    pathname.startsWith("/studio") ||
    pathname === "/about" || pathname === "/guest";

  const header = (
    <SiteHeader
      sidebarArticles={sidebarArticles}
      sidebarTags={sidebarTags}
    />
  );

  if (hideSidebar) {
    return (
      <>
        {header}
        <main data-page={pathname} data-studio={pathname.startsWith("/studio") || undefined} className={`flex-1 mx-auto w-full px-5 lg:px-10 py-10 lg:py-14 ${pathname === "/about" ? "" : "max-w-[1320px]"}`}>
          <div className="min-w-0"><div key={pathname} className="fx-page">{children}</div></div>
        </main>
      </>
    );
  }

  return (
    <>
      {header}
      <main data-page={pathname} data-studio={pathname.startsWith("/studio") || undefined} data-home-page={pathname === "/" ? "" : undefined} className="flex-1 mx-auto w-full max-w-[1320px] px-5 lg:px-10 py-8 lg:py-12">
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

              showHomeIntro={pathname === "/"}
            />
          </aside>
        </div>
      </main>
    </>
  );
}
