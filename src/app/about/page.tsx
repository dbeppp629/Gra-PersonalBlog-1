import {MessageReturn} from "@/components/layout/message-return";
import {backToMessages} from "@/lib/message-links";
import {visitorPreferences} from "@/lib/server/visitor-center";
import { guestId, guestCookie, likedComments } from "@/lib/server/guest";
/**
 * 关于我：一句话 + 图片 / 视频 / 歌 / 链接的分享流，配迷你播放器
 */
import type { Metadata } from "next";
import { cookies } from "next/headers";
import { listShares, shareStats } from "@/lib/server/shares";
import { readVisitorEmail, readVisitorNickname } from "@/lib/server/store";
import { isStudioAuthenticated } from "@/lib/server/auth";
import { CommentIdentityProvider } from "@/components/comments/comment-identity";
import { AboutBoard } from "@/components/media/about-board";
import { readAboutIntro } from "@/lib/server/about-intro";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "关于我" };

export default async function AboutPage({ searchParams }: { searchParams: Promise<Record<string,string|undefined>> }) {
  const shares = listShares();
  const jar = await cookies();

  const id = guestId(jar.get(guestCookie)?.value);
  const blogger = await isStudioAuthenticated();
  const params=await searchParams;
  const {share}=params;
  const inbox=blogger?backToMessages(params):undefined;
  return (
    <CommentIdentityProvider preferences={await visitorPreferences(id)} initialLikes={likedComments(id)} isBlogger={blogger}
      initialNickname={blogger ? "博主" : id ? await readVisitorNickname(id) : ""}
      initialEmail={!blogger && id ? await readVisitorEmail(id) : ""}>
      {inbox&&<MessageReturn inbox={inbox}/>}
      <AboutBoard inbox={inbox} key={share} intro={await readAboutIntro()} shares={shares} initialStats={shareStats(id)} initialShare={share} />
    </CommentIdentityProvider>
  );
}
