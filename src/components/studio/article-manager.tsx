"use client";

import { MotionRows } from "@/components/motion/feedback";
import { changeTags } from "@/app/studio/articles/actions";
import { useState } from "react";
import { Pencil, Search, PenLine } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { filterArticles } from "@/lib/article-list";
import { formatDate } from "@/lib/utils";
import type { Article } from "@/lib/types";
import { StudioHeading } from "./studio-heading";
import { FilterSelect } from "./filter-select";
import { useBatchTrash } from "./use-batch-trash";

export function ArticleManager({articles,drafts,scheduled}:{articles:Article[];drafts:string[];scheduled:string[]}) {
  const router = useRouter();
  const [term,setTerm] = useState("");
  const [scope,setScope] = useState("all");
  const [tag,setTag] = useState("");
  const updated=useSearchParams().get("updated");
  const saved=articles.find(a=>a.slug===updated);
  const [notice,setNotice] = useState(saved?"《"+saved.title+"》已更新":"");
  const keys = new Set(drafts);
  const tags = [...new Set(articles.flatMap(a=>a.tags))];
  const matches = filterArticles(articles,tag,term.trim().toLowerCase()).filter(a=>
    scope==="all" || (scope==="draft"?keys.has(a.slug):
      scope==="scheduled"?scheduled.includes(a.slug):!scheduled.includes(a.slug)));
  const [editing,setEditing]=useState(false);
  const [label,setLabel]=useState("");
  const batch = useBatchTrash("article",matches.map(a=>a.slug),removed=>{
    setNotice(removed.size+" 篇文章已移入回收站");
    router.refresh();
  },editing);
  async function applyTag(remove:boolean){
    setEditing(true);
    try{
      const result=await changeTags(batch.selected,label,remove);
      if(result.error){setNotice(result.error);return}
      setNotice(result.count ? result.count+" 篇文章已更新标签" : "所选文章无需修改");
      if (remove && tag === label.trim()) setTag("");
      setLabel("");
      batch.reset();
    }catch{setNotice("修改失败，请刷新后重试")}
    finally{setEditing(false)}
  }
  return <section className="article-desk mx-auto max-w-5xl">
    <StudioHeading title="文章管理" count={matches.length}>
      <div className="studio-actions">
        {!batch.active && batch.trigger}
        <Link href="/studio/editor" className="studio-action studio-action-primary"><PenLine size={18}/>写文章</Link>
      </div>
    </StudioHeading>
    <MotionRows className="article-index">
      <header>
        <fieldset disabled={batch.active} className="index-filters flex min-w-0 flex-wrap gap-3">
          <label className="article-query">
            <Search size={20} aria-hidden="true"/>
            <input type="search" value={term} onChange={e=>setTerm(e.target.value)} aria-label="搜索文章" placeholder="搜索标题、正文或标签"/>
          </label>
          <div className="flex min-w-0 flex-1 gap-3">
            <FilterSelect label="文章状态" value={scope} onChange={setScope} options={[
              {value:"all",label:"全部文章"},{value:"public",label:"已发布"},
              {value:"scheduled",label:"定时发布"},{value:"draft",label:"有修改稿"},
            ]}/>
            <FilterSelect label="标签" value={tag} onChange={setTag}
              options={[{value:"",label:"全部标签"},...tags.map(t=>({value:t,label:t}))]}/>
          </div>
        </fieldset>
        {batch.toolbar}
        {batch.active && <fieldset disabled={editing||batch.busy} className="batch-tags">
          <span className="batch-label">改标签</span>
          <input className="batch-input" list="batch-tags" aria-label="批量修改标签" placeholder="选择或输入标签" maxLength={60} value={label} onChange={e=>setLabel(e.target.value)}/>
          <datalist id="batch-tags">{tags.map(t=><option key={t} value={t}/>)}</datalist>
          <button type="button" className="studio-action" disabled={!label.trim()||!batch.selected.length} onClick={()=>applyTag(false)}>添加标签</button>
          <button type="button" className="studio-action" disabled={!tags.includes(label.trim())||!batch.selected.length} onClick={()=>applyTag(true)}>移除标签</button>
        </fieldset>}
      </header>
      {notice && <p role="status">{notice}</p>}
      {!matches.length && <p role="status">{articles.length ? "没有匹配的文章" : "还没有文章"}
        {!!articles.length && <button className="ml-4 ui-text-action" onClick={()=>{setScope("all");setTerm("");setTag("")}}>清除筛选</button>}
      </p>}
      {matches.map((a,index)=>{
        const draft=keys.has(a.slug);
        const content=<>
          <span aria-hidden="true" className="issue-number">{String(index+1).padStart(2,"0")}</span>
          <span className="issue-copy">
            <strong>{a.title}</strong>
            <span className="issue-meta">
              <time dateTime={a.publishedAt}>{formatDate(a.publishedAt)}</time>
              {draft&&<b>修改稿</b>}
              {scheduled.includes(a.slug)&&<b>定时</b>}
              {a.tags.map(t=><span key={t}>#{t}</span>)}
            </span>
          </span>
        </>;
        return batch.active
          ? <label className="issue-row" data-motion-id={a.slug} key={a.slug}>{content}{batch.checkbox(a.slug,a.title,false)}</label>
          : <div key={a.slug} className="issue-entry" data-motion-id={a.slug}><Link className="issue-row min-w-0 flex-1" prefetch={false} href={"/studio/editor?slug="+encodeURIComponent(a.slug)+(draft?"&resume=1":"")}>{content}<span className="issue-edit"><Pencil size={16}/><span>编辑</span></span></Link><Link className="issue-history" href={"/studio/interactions?topic="+encodeURIComponent(a.slug)}>互动记录<span aria-hidden="true"> ↗</span></Link></div>;
      })}
    </MotionRows>
  </section>;
}
