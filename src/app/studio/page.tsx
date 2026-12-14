/**
 * 博主工作台首页（服务端入口）
 * 页面正常输出 HTML，登录校验由 StudioAuthGuard 在客户端完成，
 * 数据接口仍由服务端鉴权。
 */
import type { Metadata } from "next";
import { StudioAuthGuard } from "@/components/studio/studio-auth-guard";
import { DashboardContent } from "@/components/studio/dashboard-content";

export const metadata: Metadata = {
  title: "博主工作台",
  robots: { index: false, follow: false },
};

export default function StudioDashboardPage() {
  return (
    <StudioAuthGuard>
      <DashboardContent />
    </StudioAuthGuard>
  );
}
