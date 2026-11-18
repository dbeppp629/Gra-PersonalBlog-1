/**
 * 安全设置页（服务端入口）
 * 受工作台登录保护，交互逻辑见 security-content.tsx
 */
import type { Metadata } from "next";
import { StudioAuthGuard } from "@/components/studio/studio-auth-guard";
import { SecurityContent } from "@/components/studio/security-content";

export const metadata: Metadata = {
  title: "安全设置",
  robots: { index: false, follow: false },
};

export default function StudioSecurityPage() {
  return (
    <StudioAuthGuard>
      <SecurityContent />
    </StudioAuthGuard>
  );
}
