"use client";

import { useEffect, useRef, useState } from "react";
import {MessageReturn} from "@/components/layout/message-return";
import { X } from "lucide-react";
import { CommentSection } from "@/components/comments/comment-section";
import type { Comment } from "@/lib/types";
import type { Share } from "@/lib/server/shares";

export function ShareDiscussion({ inbox, share, close, onCountChange }: {
  inbox?:string;
  share: Share;
  close: () => void;
  onCountChange: (count: number) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [comments, setComments] = useState<Comment[] | null>(null);
  const [pin,setPin]=useState("");
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const el = dialog.current!;
    el.showModal();
    return () => el.close();
  }, []);
  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/comments?shareId=" + encodeURIComponent(share.id), {
      signal: controller.signal, cache: "no-store",
    }).then(async res => {
      if (!res.ok) throw new Error();
      const data = await res.json();
      if (!controller.signal.aborted) {setPin(data.pin);setComments(data.comments);}
    }).catch(() => {
      if (!controller.signal.aborted) setFailed(true);
    });
    return () => controller.abort();
  }, [share.id, attempt]);
  return (
    <dialog ref={dialog} onCancel={close} aria-label="分享评论"
      className="share-discussion">
      <div className="discussion-bar">
        <p className="min-w-0 flex-1 truncate font-bold">{share.title || share.text}</p>
        {inbox&&<MessageReturn inbox={inbox}/>}
        <button type="button" aria-label="关闭评论" onClick={close} className="reaction-button"><X size={21} /></button>
      </div>
      {comments ? (
        <CommentSection initialPin={pin} articleSlug={`share:${share.id}`} shareId={share.id}
          initialComments={comments} onCountChange={onCountChange} />
      ) : failed ? (
        <button className="reaction-button mt-4" onClick={() => { setFailed(false); setAttempt(n => n + 1); }}>加载失败，重试</button>
      ) : <p role="status" className="pt-5">正在加载评论…</p>}
    </dialog>
  );
}
