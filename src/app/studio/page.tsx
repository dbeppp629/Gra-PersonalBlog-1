/**
 * 博主工作台首页（服务端入口）
 * 数据接口仍由服务端鉴权。
 */
import type { Metadata } from "next";
import { requireStudio } from "@/components/studio/studio-auth-guard";
import { DashboardContent } from "@/components/studio/dashboard-content";
import { readAboutIntro } from "@/lib/server/about-intro";

export const metadata: Metadata = {
  title: "博主工作台",
  robots: { index: false, follow: false },
};

export default async function StudioDashboardPage() {
  await requireStudio("/studio");
  return (
    <DashboardContent aboutIntro={await readAboutIntro()} />
  );
}
