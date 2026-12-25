"use client";

import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import { createPortal } from "react-dom";
import type { Comment } from "@/lib/types";
import { isValidEmail } from "@/lib/utils";

import type { visitorPreferences } from "@/lib/server/visitor-center";

type Preferences = Awaited<ReturnType<typeof visitorPreferences>>;
interface Identity {
  preferences:Preferences;
  likedIds:Set<string>;
  setLikedIds:React.Dispatch<React.SetStateAction<Set<string>>>;
  nickname: string;
  email: string;
  isBlogger: boolean;
  remembered: boolean;
  setNickname: (value: string) => void;
  setEmail: (value: string) => void;
  notify:boolean;
  setNotify:(value:boolean)=>void;
  onPublished: (comment:Comment,pending:boolean)=>void;
}

const CommentIdentity = createContext<Identity | null>(null);

export function useCommentIdentity() {
  const identity = useContext(CommentIdentity);
  if (!identity) throw new Error("评论组件需要 CommentIdentityProvider");
  return identity;
}

export function CommentIdentityProvider({
  initialNickname, initialEmail, isBlogger, children,initialLikes=[],preferences,
}: {
  initialLikes?:string[];
  preferences:Preferences;
  initialNickname: string;
  initialEmail: string;
  isBlogger: boolean;
  children: ReactNode;
}) {
  const [likedIds,setLikedIds]=useState(()=>new Set(initialLikes));
  const [nickname, setNickname] = useState(initialNickname);
  const [email, setEmail] = useState(initialEmail);
  const [remembered, setRemembered] = useState(
    isBlogger || (!!initialNickname.trim() && isValidEmail(initialEmail))
  );
  const [notify,setNotify] = useState(preferences.mail && preferences.notifications!==false && !preferences.muted);
  const [last,setLast] = useState<{comment:Comment; pending:boolean;notify:boolean}>();
  const [error,setError] = useState("");
  const seconds=preferences.seconds;
  const showClaimHint = preferences.claimHint && preferences.mail && !preferences.confirmed && !isBlogger;
  useEffect(()=>{
    if (!last) return;
    const timer = setTimeout(()=>setLast(undefined),(seconds || (showClaimHint ? 10 : 4))*1000);
    return ()=>clearTimeout(timer);
  },[last,seconds,showClaimHint]);
  function onPublished(comment:Comment,pending:boolean) {
    if (isBlogger) return;
    if (!pending) setRemembered(true);
    setNickname(nickname.trim());
    setEmail(email.trim());
    setError("");
    setLast({comment,pending,notify});
  }
  async function undo() {
    if (!last) return;
    const c = last.comment;
    try {
      const res = await fetch("/api/comments?id="+encodeURIComponent(c.id)+(c.articleSlug.startsWith("share:")?"&share=1":""),{method:"DELETE"});
      if (!res.ok) throw Error();
      window.dispatchEvent(new CustomEvent("moon:withdraw",{detail:c}));
      setLast(undefined);
    } catch { setError("无法撤回，请刷新查看"); }
  }
  return <CommentIdentity.Provider value={{preferences,likedIds,setLikedIds,nickname,email,isBlogger,remembered,setNickname,setEmail,onPublished,notify,setNotify}}>
    {children}
    {last && createPortal(<div className="fixed bottom-5 left-1/2 z-[120] w-max max-w-[94vw] -translate-x-1/2 rounded-panel bg-onyx px-5 py-3 text-sm text-mist shadow-lg">
      <div className="flex items-center gap-4 font-bold">
        <span className="mr-auto" role="status">{error || (last.pending ? "已提交，等待审核" : last.notify ? "已发表 · 已申请回复通知" : "已发表")}</span>
        {seconds>0&&<button className="shrink-0 text-accent" onClick={undo}>撤回</button>}
        <button aria-label="关闭提示" onClick={()=>setLast(undefined)}>×</button>
      </div>
      {showClaimHint && <p className="mt-2 max-w-xs border-t border-mist/25 pt-2 text-xs leading-relaxed">
        <Link className="font-bold text-accent underline underline-offset-2" href="/guest">认领邮箱</Link>
        后，换设备也能找回留言和收到的回复。
      </p>}
    </div>,document.querySelector("dialog[open].share-discussion") ?? document.body)}
  </CommentIdentity.Provider>;
}

export function GuestOptions(){
  const {notify,setNotify,remembered,isBlogger,nickname,preferences}=useCommentIdentity();
  if(isBlogger)return null;
  return <div className="guest-tools">
    {remembered && <strong>{nickname}{preferences.confirmed?" · 已认领":""}</strong>}
    {preferences.mail&&preferences.notifications!==false&&!preferences.muted&&<label>
      <input type="checkbox" role="switch" checked={notify} onChange={e=>setNotify(e.target.checked)}/>
      回复时邮件通知
    </label>}
    <Link href="/guest">{preferences.muted?"管理通知":preferences.confirmed||!preferences.mail?"我的互动":remembered?"认领或切换身份":"我的互动"}</Link>
  </div>
}
