/**
 * 工作台消息页
 * 按时间倒序展示全站评论，博主可回复或删除
 */
import {rules} from "@/lib/server/interaction";
import type { Metadata } from "next";
import { requireStudio } from "@/components/studio/studio-auth-guard";
import { MessagesContent } from "@/components/studio/messages-content";

export const metadata: Metadata = {
  title: "评论与消息",
  robots: { index: false, follow: false },
};

export default async function MessagesPage() {
  await requireStudio("/studio/messages");
  return (
    <MessagesContent maxLength={rules().maxLength} />
  );
}
