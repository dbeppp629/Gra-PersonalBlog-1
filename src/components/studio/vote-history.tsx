import { Heart } from "lucide-react";
import { reactions, ReactionMark } from "@/components/rating/reactions";
import Link from "next/link";
import {revalidatePath} from "next/cache";
import {requireStudio} from "./studio-auth-guard";
import {ConfirmAction} from "./confirm-action";
import {getDb} from "@/lib/server/db";
import {voteEmoji,setCommentLike} from "@/lib/server/store";
import {setShareLike} from "@/lib/server/shares";

async function remove(form:FormData){
  "use server";
  await requireStudio("/studio/interactions");
  const value=(key:string)=>String(form.get(key)??"");
  const topic=value("topic"), voter=value("voter"), share=topic.startsWith("share:");
  if(value("comment"))setCommentLike(value("comment"),share?topic.slice(6):undefined,voter,false);
  else if(share)setShareLike(topic.slice(6),voter,false);
  else voteEmoji(topic,voter,value("emoji"),false);
  revalidatePath("/","layout");
}

export function VoteHistory({topic="",visitor="",comment="",page}:{
  topic?:string;visitor?:string;comment?:string;page?:string;
}){
  const index=Math.min(100000,Math.max(1,parseInt(page??"",10)||1));
  const rows=getDb().prepare(`
    WITH votes AS (
      SELECT a.slug topic,a.title title,e.voter,e.emoji,'' comment,'' excerpt
      FROM emoji_votes e JOIN articles a ON e.articleId=a.id WHERE a.deletedAt IS NULL
      UNION ALL
      SELECT 'share:'||s.id,coalesce(nullif(s.title,''),substr(s.text,1,48)),l.visitorId,'','',''
      FROM share_likes l JOIN shares s ON l.shareId=s.id WHERE s.deletedAt IS NULL
      UNION ALL
      SELECT a.slug,a.title,l.voter,'',c.id,substr(c.content,1,60)
      FROM article_comment_votes l JOIN comments c ON c.id=l.commentId JOIN articles a ON a.id=c.articleId
      WHERE a.deletedAt IS NULL AND c.deletedAt IS NULL
      UNION ALL
      SELECT 'share:'||s.id,coalesce(nullif(s.title,''),substr(s.text,1,48)),l.voter,'',c.id,substr(c.content,1,60)
      FROM share_comment_votes l JOIN share_comments c ON c.id=l.commentId JOIN shares s ON s.id=c.shareId
      WHERE s.deletedAt IS NULL AND c.deletedAt IS NULL
    )
    SELECT votes.*,v.nickname FROM votes LEFT JOIN visitors v ON v.id=votes.voter
    WHERE ($visitor='' OR voter=$visitor) AND ($topic='' OR topic=$topic) AND ($comment='' OR comment=$comment)
    ORDER BY topic,comment,emoji,voter LIMIT 21 OFFSET $offset
  `).all({$visitor:visitor,$topic:topic,$comment:comment,$offset:(index-1)*20});
  const href=(p:number)=>visitor?"/studio/readers?"+new URLSearchParams({focus:visitor,days:"0",votes:String(p)})+"#votes":
    "/studio/interactions?"+new URLSearchParams({topic,comment,page:String(p)})+"#votes";
  return <section id="votes" className="my-6 scroll-mt-24">
    <h3 className="font-black text-xl">{comment?"评论获赞明细":"点赞与表情记录"}</h3>
    {comment&&<Link className="ui-text-action" href={"/studio/interactions?topic="+encodeURIComponent(topic)+"#votes"}>查看全部互动</Link>}
    <p className="py-2 text-sm opacity-75">仅列出仍保留的访客互动记录，历史汇总数字可能没有对应明细。</p>
    {!rows.length&&<p>暂无记录</p>}
    {rows.slice(0,20).map(r=>{
      const fields={topic:String(r.topic),comment:String(r.comment),voter:String(r.voter),emoji:String(r.emoji)};
      const label = fields.emoji ? reactions.find(item=>item.emoji===fields.emoji)?.label ?? fields.emoji
        : fields.comment ? "评论点赞" : "分享点赞";
      return <div className="flex flex-wrap gap-3 items-center border-b border-line py-3" key={JSON.stringify(fields)}>
        <strong className="vote-mark">
          {fields.emoji ? <ReactionMark emoji={fields.emoji}/> : <><Heart size={19} aria-hidden="true"/>{label}</>}
        </strong>
        <div className="min-w-0 flex-1 break-all">
          {visitor?<Link className="ui-text-action" href={"/studio/interactions?topic="+encodeURIComponent(fields.topic)}>{String(r.title||"分享")}</Link>:
            r.nickname?<Link className="ui-text-action" href={"/studio/readers?days=0&focus="+encodeURIComponent(fields.voter)}>{String(r.nickname)}</Link>:"匿名访客"}
          {fields.comment&&<Link className="block text-sm" href={"/studio/messages?topic="+encodeURIComponent(fields.topic)+"#message-"+fields.comment}>“{String(r.excerpt)}”</Link>}
        </div>
        <ConfirmAction action={remove} label="移除" description={"移除这条"+label+"记录并扣减对应数量？"} fields={fields}/>
      </div>;
    })}
    <nav className="flex gap-4 mt-3">{index>1&&<Link href={href(index-1)}>上一页</Link>}{rows.length>20&&<Link href={href(index+1)}>下一页</Link>}</nav>
  </section>;
}
