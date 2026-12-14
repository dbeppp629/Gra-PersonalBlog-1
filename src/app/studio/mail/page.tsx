/**
 * 工作台邮箱设置页
 * 修改 SMTP 配置、发送测试邮件、查看最近发送记录与统计数据
 */
import type { Metadata } from "next";
import { StudioAuthGuard } from "@/components/studio/studio-auth-guard";
import { MailContent } from "@/components/studio/mail-content";

export const metadata: Metadata = {
  title: "邮箱设置",
  robots: { index: false, follow: false },
};

export default function StudioMailPage() {
  return (
    <StudioAuthGuard>
      <MailContent />
    </StudioAuthGuard>
  );
}
