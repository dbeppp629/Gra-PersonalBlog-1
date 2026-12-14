/**
 * 关于我：一句话 + 图片 / 视频 / 歌 / 链接的分享流，配迷你播放器
 */
import type { Metadata } from "next";
import { listShares } from "@/lib/server/shares";
import { AboutBoard } from "@/components/media/about-board";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "关于我" };

export default function AboutPage() {
  const shares = listShares();
  return (
    <div>
      <h1 className="mb-12 font-display text-[clamp(3.5rem,10vw,8rem)] font-black leading-none tracking-[-0.035em]">
        <span className="marker-title">关于我</span>
      </h1>
      {shares.length === 0 ? (
        <p className="font-display text-4xl font-black">还没有分享，博主正在酝酿。</p>
      ) : (
        <AboutBoard shares={shares} />
      )}
    </div>
  );
}
