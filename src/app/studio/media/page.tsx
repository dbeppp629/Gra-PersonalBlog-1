/**
 * 工作台媒体库：上传素材、管理影片与歌单
 */
import type { Metadata } from "next";
import { requireStudio } from "@/components/studio/studio-auth-guard";
import { MediaContent } from "@/components/studio/media-content";

export const metadata: Metadata = {
  title: "关于我 · 分享",
  robots: { index: false, follow: false },
};

export default async function StudioMediaPage() {
  await requireStudio("/studio/media");
  return (
    <MediaContent />
  );
}
