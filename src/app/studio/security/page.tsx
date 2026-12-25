/**
 * 登录管理页（服务端入口）
 * 受工作台登录保护，交互逻辑见 security-content.tsx
 */
import type { Metadata } from "next";
import { requireStudio } from "@/components/studio/studio-auth-guard";
import { SecurityContent } from "@/components/studio/security-content";

export const metadata: Metadata = {
  title: "登录管理",
  robots: { index: false, follow: false },
};

export default async function StudioSecurityPage() {
  await requireStudio("/studio/security");
  return (
    <SecurityContent />
  );
}
