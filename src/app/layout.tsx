/**
 * 根布局组件
 *
 * 杂志风：
 * - 顶部黑色细条（品牌 + 控制按钮），首页另有巨型 MOON 刊头
 * - 主体宽版，无竖线分隔
 * - 页脚为巨型字标
 */
import type { Metadata } from "next";
import Link from "next/link";
import { cookies } from "next/headers";
import { LanguageProvider } from "@/lib/i18n";
import { LANG_COOKIE, isLang, type Lang } from "@/lib/i18n-languages";
import "./globals.css";
import "./home.css";
import "./motion.css";
import { ThemeProvider } from "@/app/theme-provider";
import { SiteHeader } from "@/components/layout/site-header";
import { MotionLayer } from "@/components/motion/motion-layer";
import { MainShell } from "@/components/layout/main-shell";
import { getMergedArticles, getUnreadCommentCount } from "@/lib/server/articles-server";
import { isStudioAuthenticated } from "@/lib/server/auth";
import { formatDate } from "@/lib/utils";

// 侧边栏数据来自 fs JSON（用户可新建文章），布局需要动态渲染
export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: {
    default: "Moon 的个人博客",
    template: "%s — Moon 的个人博客",
  },
  description:
    "一个分享前端技术、全栈实践和生活随笔的个人博客。",
  keywords: ["博客", "Next.js", "React", "TypeScript", "前端", "全栈"],
  authors: [{ name: "Moon" }],
  creator: "Moon",
};

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  // 侧边栏数据：博主登录后可在时间轴看到定时文章
  const merged = await getMergedArticles(await isStudioAuthenticated());
  const sidebarArticles = merged.map((a) => ({
    slug: a.slug,
    title: a.title,
    excerpt: a.excerpt,
    tags: a.tags,
    date: formatDate(a.publishedAt),
  }));
  // 标签：所有文章里提取（去重）
  const sidebarTags = Array.from(
    new Set(merged.flatMap((a) => a.tags))
  );
  // 工作台消息角标：未读评论数（不含博主自己的回复）
  const studioUnreadCount = await getUnreadCommentCount();
  const langCookie = (await cookies()).get(LANG_COOKIE)?.value;
  const initialLang: Lang = isLang(langCookie) ? langCookie : "zh";

  return (
    <html lang={initialLang === "zh" ? "zh-CN" : initialLang} suppressHydrationWarning>
      <head>
        {/* eslint-disable-next-line @next/next/no-page-custom-font */}
        <link
          rel="stylesheet"
          href="https://fonts.googleapis.com/css2?family=Bodoni+Moda:ital,opsz,wght@0,6..96,500..900;1,6..96,500..900&family=Noto+Serif+SC:wght@400;700;900&display=swap"
        />
      </head>
      <body>
        <LanguageProvider initialLang={initialLang}>
        <ThemeProvider
          attribute="class"
          defaultTheme="light"
          enableSystem
          disableTransitionOnChange={false}
        >
          <div className="min-h-screen flex flex-col">
            <MotionLayer />
            {/* 顶部亮色块 banner */}
            <SiteHeader
              sidebarArticles={sidebarArticles}
              sidebarTags={sidebarTags}
              studioUnreadCount={studioUnreadCount}
            />

            {/* 主体：居中；工作台/预览页隐藏右侧边栏，新建文章页展示（见 MainShell） */}
            <MainShell sidebarArticles={sidebarArticles} sidebarTags={sidebarTags}>
              {children}
            </MainShell>

            {/* 页脚：巨型字标 */}
            <footer className="site-footer">
              <div className="site-footer-mark" aria-hidden="true">MOON</div>
              <nav className="site-footer-nav" aria-label="Footer">
                <Link href="/">文章</Link>
                <Link href="/about">关于我</Link>
                <Link href="/studio">工作台</Link>
                <a href="#top">回到顶部 ↑</a>
              </nav>
              <p>© {new Date().getFullYear()} Moon · Next.js + TailwindCSS</p>
            </footer>
          </div>
        </ThemeProvider>
        </LanguageProvider>
      </body>
    </html>
  );
}
