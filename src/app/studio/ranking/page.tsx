import { MotionRows } from "@/components/motion/feedback";
import {heat,articleOptions,shareOptions,rankContent,valueFor,displayMetric} from "@/lib/content-ranking";
import Link from "next/link";
import { shareLabels as kinds } from "@/lib/share-kinds";
import { ChevronDown } from "lucide-react";
import { ArticleReactions } from "@/components/studio/article-reactions";
import { commentTree } from "@/lib/comment-tree";
import { StudioHeading } from "@/components/studio/studio-heading";
import { requireStudio } from "@/components/studio/studio-auth-guard";
import { getArticleRanking, getAllCommentsForStudio } from "@/lib/server/articles-server";
import { getShareOverview } from "@/lib/server/shares";
import { contentStats, type ContentStats } from "@/lib/server/content-stats";
import type { Comment } from "@/lib/types";

export const metadata = { title: "内容统计", robots: { index: false } };

const percent=(n:number|null)=>n===null?"—":Number(n.toFixed(1))+"%";
const duration=(n:number|null)=>n===null?"—":Math.round(n)+" 秒";

function metrics(s:ContentStats,kind:string){
  const data:Record<string,string|number>={
    综合热度:displayMetric(heat(s),"heat"),
    [kind==="article"?"浏览":"曝光"]:s.views,平均停留:duration(s.dwell),互动率:percent(s.engagement),评论率:percent(s.commentRate),
  };
  if(kind==="article")return {...data,有效阅读:s.reads,到达末段:s.ends,阅读完成率:percent(s.completion)};
  data.点赞率=percent(s.likeRate);
  if(kind==="music"||kind==="video"){
    data.播放次数=s.plays;
    data[kind==="music"?"完整播放率":"完播率"]=percent(s.playRate);
    data[kind==="music"?"平均收听":"平均观看"]=duration(s.playTime);
  }
  const action=kind==="image"?"放大":kind==="link"?"点击":kind==="movie"||kind==="game"?"短评展开":
    kind==="embed"||kind==="video"?"打开":kind==="music"&&s.opens?"外链点击":"";
  if(action){
    data[action+"次数"]=s.opens;
    data[action+"率"]=percent(s.openRate);
  }
  return data;
}

export default async function RankingPage({searchParams}:{searchParams:Promise<{type?:string;sort?:string}>}) {
  await requireStudio("/studio/ranking");
  const params=await searchParams;
  const share=params.type==="share";
  const all=params.type==="all";
  const stats=contentStats();
  const shares=share||all?getShareOverview(true).hot.map(a=>({
    id:a.id,topic:"share:"+a.id,title:a.title||a.text||kinds[a.kind],kind:a.kind,
    meta:kinds[a.kind]+" · "+a.likes+" 赞 · "+a.comments+" 条访客评论",
    reactions:[],s:stats("share:"+a.id)
  })):[];
  const articles=share?[]:(await getArticleRanking()).map(a=>({
    id:a.slug,topic:a.slug,title:a.title,kind:"article",
    meta:"文章 · "+a.views+" 次累计浏览 · "+a.comments+" 条评论",reactions:a.reactions,s:stats(a.slug)
  }));
  const entries=[...articles,...shares];
  const options=all?[articleOptions[0]]:share?shareOptions:articleOptions;
  const sort=options.find(([key])=>key===params.sort)?.[0]??options[0][0];
  const items=rankContent(entries,sort);
  const comments=new Map<string,Comment[]>();
  for(const c of await getAllCommentsForStudio()){
    const group=comments.get(c.articleSlug)??[];
    group.push(c);
    comments.set(c.articleSlug,group);
  }
  return <section className="mx-auto max-w-5xl">
    <StudioHeading title={all?"综合热度总榜":share?"分享统计":"文章统计"} count={items.length}>
      <nav className="flex flex-wrap gap-4 font-bold">
        {!all&&<Link className="folio-back" href="/studio/ranking?type=all">综合热度总榜</Link>}
        {(all||share)&&<Link className="folio-back" href="/studio/ranking">文章统计</Link>}
        {!share&&<Link className="folio-back" href="/studio/ranking?type=share">分享统计</Link>}
      </nav>
    </StudioHeading>
    {!all&&<nav className="rank-sort" aria-label="统计指标">
      {options.map(([key,label])=><Link key={key} aria-current={sort===key?"page":undefined}
        href={"/studio/ranking?"+(share?"type=share&":"")+"sort="+key}>{label}</Link>)}
    </nav>}
    <details className="my-5">
      <summary className="cursor-pointer font-bold">近 30 天表现 · 统计口径</summary>
      <p className="mt-2 leading-relaxed">按近 30 天的实际数据统计，缺少样本时显示 —。互动率按发生点赞、表情或留言的浏览占比计算。
        {all?"文章和分享按同一套权重计算。":share?"分享卡片进入视野计曝光，同次曝光的相同动作只计一次。站内音视频播放至结尾且覆盖至少 95% 才计完整播放，外部播放器仅记录打开或跳转。":"前台停留满 5 秒计一次有效阅读，期间到达末段计为读完。"}
      </p>
      <p className="mt-2">每次浏览或曝光计 1 分，有效阅读、打开或播放各计 2 分，读完、播完、点赞或表情反馈各计 3 分，留言计 5 分。每累计 30 秒加 1 分，单次最多计入 60 秒。同次访问中的同类互动只计一次。</p>
    </details>
    {!items.length&&<p>暂无内容</p>}
    <MotionRows as="ol" className="rank-list">
      {items.map((item,index)=>{
        const {rows,byId}=commentTree(comments.get(item.topic)??[],new Set());
        const isShare=item.kind!=="article";
        const n=valueFor(item,sort);
        return <li key={item.topic} id={all?item.topic:item.id} className="scroll-mt-24">
          <details className="group">
            <summary className="flex items-center gap-3 sm:gap-5">
              <span className="font-display text-3xl text-print-accent">{String(index+1).padStart(2,"0")}</span>
              <span className="min-w-0 flex-1">
                <strong className="block text-lg [overflow-wrap:anywhere]">{item.title}</strong>
                <span className="text-sm">{item.meta}</span>
                <ArticleReactions reactions={item.reactions}/>
              </span>
              <b className="font-display text-xl sm:text-3xl">{displayMetric(n,sort)}</b>
              <ChevronDown className="size-5 shrink-0 transition-transform group-open:rotate-180"/>
            </summary>
            <dl className="grid grid-cols-2 sm:grid-cols-4 gap-3 bg-onyx text-mist p-5">
              {Object.entries(metrics(item.s,item.kind)).map(([label,v])=><div key={label}>
                <dt>{label}</dt><dd className="font-display font-black text-2xl text-accent">{v}</dd>
              </div>)}
            </dl>
            <div className="px-5 py-4 bg-surface">
              <div className="flex justify-between font-bold"><span>评论 · {rows.length}</span>
                <Link href={(isShare?"/studio/media#share-":"/studio/editor?slug=")+encodeURIComponent(item.id)}>{isShare?"管理分享":"编辑文章"}</Link>
              </div>
              {rows.map(({comment:c,depth})=><article key={c.id} style={{marginInlineStart:Math.min(depth,3)*12}} className="pt-4 [overflow-wrap:anywhere]">
                <header className="flex gap-3 flex-wrap">
                  <strong className={c.isAuthor?"bg-accent text-onyx px-1":""}>{c.nickname}</strong>
                  {c.parentId&&byId.has(c.parentId)&&<span>回复 @{byId.get(c.parentId)?.nickname}</span>}
                  <time className="ml-auto" dateTime={c.createdAt}>{new Date(c.createdAt).toLocaleString("zh-CN",{timeZone:"Asia/Shanghai"})}</time>
                </header>
                {c.quote&&<blockquote className="border-l-2 border-accent pl-3">{c.quote}</blockquote>}
                <p className="whitespace-pre-wrap">{c.content}</p>
              </article>)}
            </div>
          </details>
        </li>;
      })}
    </MotionRows>
  </section>;
}
