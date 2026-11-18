/**
 * 根布局组件
 *
 * 杂志编辑风：
 * - 亮色块全宽 banner（柠檬黄）作为头部
 * - 主体内容居中，最大宽度 1080px
 * - 右侧边栏与正文用竖线分隔（而非卡片）
 * - 白底 + 波点背景由 globals.css 控制
 */
import type { Metadata } from "next";
import "./globals.css";
import { ThemeProvider } from "@/app/theme-provider";
import { SiteHeader } from "@/components/layout/site-header";
import { MainShell } from "@/components/layout/main-shell";
import { getMergedArticles, getUnreadCommentCount } from "@/lib/server/articles-server";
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
  // 侧边栏数据：合并 mock + 用户文章，序列化为最小结构传给客户端组件
  const merged = await getMergedArticles();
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

  return (
    <html lang="zh-CN" suppressHydrationWarning>
      <body>
        <ThemeProvider
          attribute="class"
          defaultTheme="light"
          enableSystem
          disableTransitionOnChange={false}
        >
          <div className="min-h-screen flex flex-col">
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

            {/* 页脚：简单细线 */}
            <footer className="border-t border-[color:var(--color-line)] py-6 text-center text-xs text-[color:var(--color-ink-soft)]/60">
              <p>© {new Date().getFullYear()} Moon 的博客 · Next.js + TailwindCSS</p>
            </footer>
          </div>
        </ThemeProvider>
      </body>
    </html>
  );
}
