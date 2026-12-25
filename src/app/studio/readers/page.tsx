import {ReaderProfile} from "@/components/studio/reader-profile";
import { ReaderEmail } from "@/components/studio/reader-email";
import { ReaderFilters } from "@/components/studio/reader-filters";
import Link from "next/link";
import {PeriodPicker, selectedPeriod} from "@/components/studio/period-picker";
import { StudioHeading } from "@/components/studio/studio-heading";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { requireStudio } from "@/components/studio/studio-auth-guard";
import { ConfirmAction } from "@/components/studio/confirm-action";
import { readerSummary, anonymizeReader } from "@/lib/server/readers";
import { getAllCommentsForStudio } from "@/lib/server/articles-server";

const path = "/studio/readers";
const date = (iso: string) => new Date(iso).toLocaleString("zh-CN",{ timeZone:"Asia/Shanghai" });

async function anonymize(form: FormData) {
  "use server";
  await requireStudio(path);
  const ok = anonymizeReader(String(form.get("id")),String(form.get("version")));
  revalidatePath("/", "layout");
  redirect(path + (ok ? "?status=done" : "?status=changed"));
}

type Filters = { focus?:string; votes?:string; days?: string; q?: string; page?: string; id?: string; type?:string;status?: string };

export default async function ReadersPage({ searchParams }: { searchParams: Promise<Filters> }) {
  await requireStudio(path);
  const params = await searchParams;
  const days = selectedPeriod(params.days);
  const q = String(params.q ?? "").trim().slice(0,50);
  const stats = readerSummary(days);

  const leaders = stats.readers.filter(r => r.latest)
    .sort((a,b) => (b.articles+b.shares) - (a.articles+a.shares)).slice(0,3);
  const type=params.type??"";
  const matches=stats.readers.filter(r=>(type==="confirmed"?r.confirmed:type==="active"?r.latest:type==="local"?!r.confirmed:true)&&r.nickname.toLowerCase().includes(q.toLowerCase()));
  const pages = Math.max(1, Math.ceil(matches.length / 20));
  const focus=matches.findIndex(r=>r.id===params.focus);
  const page = focus>=0?1+Math.floor(focus/20):Math.min(pages,Math.max(1,parseInt(params.page ?? "",10) || 1));
  const rows = matches.slice((page-1)*20,page*20);
  const selected = rows.find(r => r.id === (params.focus||params.id));
  const posts = selected ? (await getAllCommentsForStudio()).filter(c =>
    !c.isAuthor && c.visitorId === selected.id && c.createdAt >= stats.since && c.createdAt <= stats.until) : [];
  const href = (patch: Record<string,string>) => path + "?" + new URLSearchParams({ q,type, days:String(days), page:String(page), ...patch });
  return (
    <section className="readers-page mx-auto max-w-5xl">
      <StudioHeading title="访客管理">
        <PeriodPicker days={days} href={d=>href({days:String(d),page:"1"})}/>
      </StudioHeading>
      <h2 className="mb-3 mt-7 text-2xl font-black">活跃读者</h2>
      {!leaders.length && <p>这段时间还没有读者留言</p>}
      <div className="grid gap-3 sm:grid-cols-3">
        {leaders.map(reader => (
          <Link key={reader.id}
            href={href({ q:"",type:"", id:reader.id, page:String(1+Math.floor(stats.readers.indexOf(reader)/20)) })+"#reader-"+reader.id}
            className="flex min-w-0 items-center gap-3 rounded-full bg-accent py-2 pl-2 pr-5 text-[#0d0d12] transition-transform hover:-translate-y-0.5">
            <span className="grid size-10 shrink-0 place-items-center rounded-full bg-[#0d0d12] font-black text-accent">{Array.from(reader.nickname)[0]}</span>
            <span className="min-w-0">
              <strong className="block truncate text-sm">{reader.nickname} · {reader.articles+reader.shares} 条评论</strong>
              <span className="block truncate text-xs opacity-70">“{reader.excerpt}”</span>
            </span>
          </Link>
        ))}
      </div>
      <ReaderFilters key={JSON.stringify([days,type,q])} days={days} type={type} query={q} count={matches.length} />
      {params.status && <p role="status">{params.status === "done" ? "已匿名化访客资料" : "资料已变化，请核实后重试"}</p>}
      {!matches.length && <p>暂无匹配的访客</p>}
      {rows.map(r => <article key={r.id} id={"reader-"+r.id} className="scroll-mt-24 reader-line">
        <div className="flex flex-wrap items-center gap-4">
          <div className="mr-auto min-w-0 break-all"><h3 className="text-xl font-black">{r.nickname}</h3><p><ReaderEmail key={r.updatedAt} id={r.id} masked={r.email} />{r.confirmed && " · 已认领"}</p></div>
          <div className="text-sm"><p className="font-bold">文章 {r.articles} · 分享 {r.shares} · 活跃 {r.activeDays} 天</p>
            {r.latest ? "最近留言 " + date(r.latest) : "期间无留言"}</div>
          <Link scroll={false} className="ui-pill"
            href={href({id:r === selected ? "" : r.id})}>{r === selected ? "收起" : "访客档案"}</Link>
        </div>
        {r === selected && <div className="mt-4 rounded-2xl bg-surface p-4">
          <ReaderProfile id={r.id} votes={params.votes}/>
          {posts.map(c => <Link key={c.id} className="block border-b border-[var(--color-line)] py-3 ui-text-action"
            href={"/studio/messages?topic="+encodeURIComponent(c.articleSlug)+"#message-"+c.id}>
            <p className="break-all font-bold">{c.parentId?"回复 · ":""}{c.content}</p>
            <p className="break-all text-sm">{c.articleTitle} · {date(c.createdAt)}</p>
          </Link>)}
          <ConfirmAction label="匿名化访客" action={anonymize} fields={{id:r.id,version:r.updatedAt}}
            description={"将删除「"+r.nickname+"」的访客资料，清除所有关联留言中的昵称和邮箱，包括回收站内的留言。正文保留，操作不可撤销。"} />
        </div>}
      </article>)}
      <nav className="flex items-center justify-center gap-5 py-5">
        {page>1 && <Link className="ui-pill" href={href({page:String(page-1)})}>上一页</Link>}
        {pages>1 && <span>{page} / {pages}</span>}
        {page<pages && <Link className="ui-pill" href={href({page:String(page+1)})}>下一页</Link>}
      </nav>
    </section>
  );
}
