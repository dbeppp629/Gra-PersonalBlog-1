/**
 * 工作台消息页
 * 按时间倒序展示全站评论，博主可回复或删除
 */
import type { Metadata } from "next";
import { StudioAuthGuard } from "@/components/studio/studio-auth-guard";
import { MessagesContent } from "@/components/studio/messages-content";

export const metadata: Metadata = {
  title: "消息",
  robots: { index: false, follow: false },
};

export default function MessagesPage() {
  return (
    <StudioAuthGuard>
      <MessagesContent />
    </StudioAuthGuard>
  );
}
