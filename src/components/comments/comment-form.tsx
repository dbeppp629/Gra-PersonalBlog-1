import type { FormEventHandler } from "react";
import { ArrowUpRight, Moon } from "lucide-react";
import { isValidEmail } from "@/lib/utils";
import { GuestOptions, useCommentIdentity } from "./comment-identity";

interface CommentFormProps {
  value: string;
  onChange: (text: string) => void;
  onSubmit: FormEventHandler<HTMLFormElement>;
  submitting: boolean;
  error: string | null;
  paragraph?: boolean;
  replyTo?: string;
  onCancel?: () => void;
}

export function CommentForm({value, onChange, onSubmit, submitting, error, paragraph, replyTo, onCancel}: CommentFormProps) {
  const { preferences, nickname, setNickname, email, setEmail, isBlogger, remembered } = useCommentIdentity();
  if (preferences.verifiedOnly && !preferences.confirmed && !isBlogger) {
    return <a className="comment-access" href="/guest">{preferences.mail ? "请先到访客中心认领邮箱再留言 →" : "仅已认领邮箱的访客可留言，当前暂停新认领"}</a>;
  }
  const reply = replyTo !== undefined;
  const action = paragraph ? "发布评价" : reply ? "发送回复" : "发表评论";
  const disabled = submitting || !nickname.trim() || !value.trim() || (!isBlogger && !isValidEmail(email));
  return (
    <form className={reply ? "reply-sheet" : "comment-form"} onSubmit={onSubmit}>
      {isBlogger ? (
        <div className="comment-byline"><Moon size={17} fill="currentColor" aria-hidden="true"/>博主</div>
      ) : <>
        {!remembered && <div className="comment-fields">
          <input value={nickname} onChange={e=>setNickname(e.target.value)} autoComplete="nickname"
            aria-label="昵称" placeholder="你的昵称" maxLength={20} required />
          <input type="email" value={email} onChange={e=>setEmail(e.target.value)} autoComplete="email"
            aria-label="邮箱（不公开）" placeholder="邮箱（不公开）" readOnly={preferences.confirmed} maxLength={254} required />
        </div>}
        <GuestOptions />
      </>}
      <textarea aria-label={reply ? "回复 "+replyTo : "评论内容"}
        placeholder={reply ? "回复 "+replyTo+"…" : paragraph ? "写下你对这段内容的想法…" : "写下你的想法…"}
        rows={reply ? 2 : 3} value={value} onChange={e=>onChange(e.target.value)}
        maxLength={preferences.maxLength} required />
      {error && <p role="alert">{error}</p>}
      <div className="comment-send">
        <span>{value.length} / {preferences.maxLength}</span>
        {onCancel && <button type="button" className="reaction-button" onClick={onCancel}>取消</button>}
        <button type="submit" className="reaction-button reaction-submit" disabled={disabled}>
          {submitting ? "发送中…" : action}<ArrowUpRight aria-hidden="true" size={20}/>
        </button>
      </div>
    </form>
  );
}
