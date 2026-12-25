import {PlayerProvider} from "@/components/media/player";
import {siteProfile} from "@/lib/server/site-profile";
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
import { readAppMeta } from "@/lib/server/store";
import { LanguageProvider } from "@/lib/i18n";
import { LANG_COOKIE, isLang, type Lang } from "@/lib/i18n-languages";
import "./globals.css";
import "./edition.css";
import "./home.css";
import "./motion.css";
import "./workspace.css";
import "./interactions.css";
import { ThemeProvider } from "@/app/theme-provider";
import { MotionLayer } from "@/components/motion/motion-layer";
import { MainShell } from "@/components/layout/main-shell";
import { AssistantProvider } from "@/components/layout/assistant-launcher";
import { getMergedArticles } from "@/lib/server/articles-server";
import { isStudioAuthenticated } from "@/lib/server/auth";
import { formatDate } from "@/lib/utils";

// 侧边栏数据来自 fs JSON（用户可新建文章），布局需要动态渲染
export const dynamic = "force-dynamic";

export async function generateMetadata():Promise<Metadata>{
  const {title,description,author}=await siteProfile();
  return {title:{default:title,template:"%s — "+title},description,authors:[{name:author}],creator:author};
}

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  // 侧边栏数据：博主登录后可在时间轴看到定时文章
  const profile=await siteProfile();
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
  const langCookie = (await cookies()).get(LANG_COOKIE)?.value;
  const initialLang: Lang = isLang(langCookie) ? langCookie : "zh";

  return (
    <html data-scroll-behavior="smooth" lang={initialLang === "zh" ? "zh-CN" : initialLang} suppressHydrationWarning>
      <head>
        {/* eslint-disable-next-line @next/next/no-page-custom-font */}
        <link
          rel="stylesheet"
          href="https://fonts.googleapis.com/css2?family=Bodoni+Moda:ital,opsz,wght@0,6..96,500..900;1,6..96,500..900&family=Noto+Serif+SC:wght@400;700;900&display=swap"
        />
      </head>
      <body>
        <LanguageProvider initialLang={initialLang} about={await readAppMeta("sidebar_about")}>
        <ThemeProvider
          attribute="class"
          defaultTheme="light"
          enableSystem
          disableTransitionOnChange={false}
        >
          <div className="min-h-screen flex flex-col">
            <MotionLayer />
            <PlayerProvider><AssistantProvider>
              <MainShell
                sidebarArticles={sidebarArticles}
                sidebarTags={sidebarTags}
              >
                {children}
              </MainShell>
            </AssistantProvider></PlayerProvider>

            {/* 页脚：巨型字标 */}
            <footer className="site-footer">
              <div className="site-footer-mark" aria-hidden="true">MOON</div>
              <nav className="site-footer-nav" aria-label="Footer">
                <Link href="/">文章</Link>
                <Link href="/about">关于我</Link>
                <Link href="/studio">工作台</Link>
              </nav>
              <p>© {new Date().getFullYear()} {profile.author} {profile.footer && "· "+profile.footer} {profile.contact && <a href={"mailto:"+profile.contact}>{profile.contact}</a>}</p>
            </footer>
          </div>
        </ThemeProvider>
        </LanguageProvider>
      </body>
    </html>
  );
}
