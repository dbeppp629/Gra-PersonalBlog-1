/**
 * 博主仪表盘（Client Component）
 * 由 app/studio/page.tsx 在服务端校验登录后渲染
 *
 * 顶部展示访问概览、定时文章、热门文章与最新评论，
 * 下方保留写作节奏、简介。
 */
"use client";

import { MotionRows, ChangingCount } from "@/components/motion/feedback";
import dynamic from "next/dynamic";
import { useInitialLoad } from "./use-initial-load";
import { ArticleReactions } from "./article-reactions";
import type { ContentStats } from "@/lib/server/content-stats";
import type { HotArticleItem } from "@/lib/server/articles-server";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  FileText,
  MessageSquare,
  UsersRound,
  LogOut,
  RefreshCw,
  Share2,
  MessageSquareText,
  SlidersHorizontal,
  Mail,
  ShieldCheck,
  Trash2,
  X,
} from "lucide-react";
import {articleOptions,shareOptions,rankContent,displayMetric,valueFor,type SortKey} from "@/lib/content-ranking";
import { DraftRecovery } from "./studio-update";
import { IntroCard } from "./intro-card";
import type { HotShare } from "@/lib/server/shares";
import {messageLink} from "@/lib/message-links";
import type { StudioComment as ManagedComment } from "@/lib/server/articles-server";
import { formatDate, formatDayKey } from "@/lib/utils";

const Composer = dynamic(()=>import("./media-content").then(m=>m.MediaContent),{loading:()=> <p>正在打开分享…</p>});

const detailLinkClass = "mt-6 ml-auto block w-fit bg-accent px-5 py-2.5 font-black text-onyx hover:bg-mist focus-visible:bg-mist motion-safe:transition-transform motion-safe:hover:-translate-y-1";


/** 草稿条目（只展示列表所需字段） */
interface DraftItem {
  key: string;
  title: string;
  savedAt: number;
}

interface ScheduledItem {
  slug: string;
  title: string;
  publishedAt: string;
}

/** 趋势数据点 */
interface ChartPoint {
  label: string;
  value: number;
}

/** 区块标题（与站点其他区块保持一致的荧光方块 + 字距） */
function SectionTitle({
  icon: Icon,
  children,
  extra,
}: {
  icon: React.ComponentType<{ className?: string }>;
  children: React.ReactNode;
  extra?: React.ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 mb-5">
      <h2 className="flex items-center gap-2 font-display text-2xl font-black leading-tight">
        <Icon className="w-5 h-5 text-[var(--color-primary)]" />
        {children}
      </h2>
      {extra}
    </div>
  );
}

/** 访问趋势图 */
const trendStops = [...new Set([7, 14, 30].flatMap(n =>
  Array.from({ length: n }, (_, index) => index / (n - 1))
))].sort((a,b) => a - b);

function Sparkline({ points, period }: { points: ChartPoint[]; period: number }) {
  const [cursor,setCursor]=useState<number>();
  const W = 640;
  const H = 110;
  const PAD = 6;
  const xPercent = (x: number) => (x / W) * 100 + "%";
  const yPercent = (y: number) => (y / H) * 100 + "%";
  const max = Math.max(1, ...points.map((p) => p.value));
  const stepX = points.length > 1 ? (W - PAD * 2) / (points.length - 1) : 0;
  const coords = points.map(
    (point, index) =>
      [
        PAD + index * stepX,
        H - PAD - (point.value / max) * (H - PAD * 2),
      ] as const
  );
  // All three periods use the same x coordinates so path interpolation preserves every data point.
  const line = points.length ? trendStops.map((t, i) => {
    const pos = t * (coords.length - 1);
    const lo = Math.floor(pos);
    const a = coords[lo][1];
    const b = coords[Math.min(lo + 1, coords.length - 1)][1];
    const y = a + (b - a) * (pos - lo);
    return `${i ? "L" : "M"}${(PAD + t * (W - PAD * 2)).toFixed(2)},${y.toFixed(2)}`;
  }).join(" ") : "";
  const area = points.length
    ? `${line} L${(PAD + stepX * (points.length - 1)).toFixed(1)},${H - PAD} L${PAD},${H - PAD} Z`
    : "";

  if (points.length === 0) {
    return (
      <div className="flex h-[110px] items-center justify-center text-xs text-ink-soft">
        暂无访问数据
      </div>
    );
  }

  return (
    <div className="chart-print min-h-[110px] flex-1" onPointerLeave={()=>setCursor(undefined)}>
      {cursor!==undefined && points[cursor]&&<output>{points[cursor].label}　{points[cursor].value} 次</output>}
      <input type="range" aria-label="查看每日浏览" min="0" max={points.length-1} value={cursor??points.length-1}
        onBlur={()=>setCursor(undefined)} onFocus={()=>setCursor(points.length-1)}
        onChange={e=>setCursor(e.target.valueAsNumber)}
        onPointerMove={e=>{const r=e.currentTarget.getBoundingClientRect();setCursor(Math.max(0,Math.min(points.length-1,Math.round((e.clientX-r.left)/r.width*(points.length-1)))))}}/>
    <svg className="absolute inset-0 h-full w-full pointer-events-none overflow-visible" role="img" aria-label={`近 ${period} 天访问趋势`}>
      {/* 仅曲线按画布拉伸，外层圆点用百分比定位、像素半径绘制。 */}
      <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none">
      {[0.25, 0.5, 0.75].map((fraction) => (
        <line key={fraction} x1={PAD} x2={W - PAD} y1={H * fraction} y2={H * fraction} stroke="#f3efe5" strokeOpacity="0.18" strokeWidth="0.5" />
      ))}
      <path className="trend-area" d={area} fill="var(--color-accent)" opacity="0.14" />
      <path
        className="trend-line" vectorEffect="non-scaling-stroke" d={line}
        fill="none"
        stroke="var(--color-accent)"
        strokeWidth="3"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      </svg>
      {coords.map(([x, y], index) => (
        <circle
          key={period+"-"+index}
          cx={xPercent(x)}
          cy={yPercent(y)}
          r={2.5}
          fill="var(--color-accent)"
        >
          <title>{`${points[index].label}：${points[index].value} 次`}</title>
        </circle>
      ))}
      {cursor!==undefined && coords[cursor] && <g className="trend-cursor">
        <line x1={xPercent(coords[cursor][0])} x2={xPercent(coords[cursor][0])} y2="100%" stroke="var(--color-accent)" strokeDasharray="3 4" />
        <circle cx={xPercent(coords[cursor][0])} cy={yPercent(coords[cursor][1])} r={6} fill="var(--color-primary)" stroke="var(--color-mist)" strokeWidth={2}/>
      </g>}
    </svg></div>
  );
}

/** 热力图色阶：0 篇到 4 篇以上 */
const HEATMAP_LEVELS = [
  "bg-white/10",
  "bg-accent/30",
  "bg-accent/55",
  "bg-accent/80",
  "bg-accent",
];

/** 写作热力图：按周列排布，每列 7 天 */
function WritingHeatmap({
  cells,
  offset,
}: {
  cells: { key: string; label: string; count: number }[];
  offset: number;
}) {
  return (
    <div
      className="grid gap-[5px] overflow-x-auto"
      role="img"
      aria-label="近 18 周写作热力图"
      style={{
        gridTemplateRows: "repeat(7, 14px)",
        gridAutoColumns: "14px",
        gridAutoFlow: "column",
      }}
    >
      {Array.from({ length: offset }).map((_, index) => (
        <span key={`pad-${index}`} />
      ))}
      {cells.map((cell) => (
        <span
          key={cell.key}
          title={`${cell.label}：${cell.count} 篇`}
          className={`${HEATMAP_LEVELS[Math.min(cell.count, HEATMAP_LEVELS.length - 1)]}`}
        />
      ))}
    </div>
  );
}

/** 仪表盘主页 */
export function DashboardContent({ aboutIntro }: { aboutIntro: string }) {
  const router = useRouter();
  const quick=useRef<HTMLDialogElement>(null);
  const [composing,setComposing]=useState(false);
  const [published,setPublished]=useState("");
  const [logoutError,setLogoutError]=useState(false);
  const [posting,setPosting]=useState(false);
  const [drafts, setDrafts] = useState<DraftItem[]>([]);
  const [scheduled, setScheduled] = useState<ScheduledItem[]>([]);
  const [inbox, setInbox] = useState<{ unread: number; held:number;pending:number } | null>(null);
  const [latest, setLatest] = useState<ManagedComment[]>([]);
  const [articleSort,setArticleSort]=useState<SortKey>("heat");
  const [shareSort,setShareSort]=useState<SortKey>("heat");
  const [viewPoints, setViewPoints] = useState<ChartPoint[]>([]);
  const [hotArticles, setHotArticles] = useState<(HotArticleItem & {stats:ContentStats})[]>([]);
  const [shares, setShares] = useState<{ total: number; hot: (Omit<HotShare,"text"> & {stats:ContentStats})[] }>({ total: 0, hot: [] });
  const [period, setPeriod] = useState<7 | 14 | 30>(30);
  const [overviewLoading, setOverviewLoading] = useState(true);
  const [overviewError, setOverviewError] = useState(false);
  const overviewRequest = useRef(0);

  /** 加载工作台全部概览数据 */
  const loadOverview = useCallback(async () => {
    const request = ++overviewRequest.current;
    const paths = ["/api/drafts", "/api/comments/manage?overview=1", "/api/studio/trends?overview=1"];
    const results = await Promise.allSettled(paths.map(async (path) => {
      const response = await fetch(path, { cache: "no-store" });
      if (!response.ok) throw new Error(`Failed to load ${path}`);
      return response.json();
    }));
    if (request !== overviewRequest.current) return;
    const [draftResult, commentResult, trendResult] = results;
    if (draftResult.status === "fulfilled") {
      setDrafts(Array.isArray(draftResult.value.drafts) ? draftResult.value.drafts : []);
      setScheduled(Array.isArray(draftResult.value.scheduled) ? draftResult.value.scheduled : []);
    }
    if (commentResult.status === "fulfilled") {
      const { latest, unread, pending, held } = commentResult.value;
      setLatest(latest);
      setInbox({ unread, pending, held });
    }
    if (trendResult.status === "fulfilled") {
      setShares(trendResult.value.shares);
      setViewPoints(trendResult.value.pageViews);
      setHotArticles(Array.isArray(trendResult.value.hotArticles) ? trendResult.value.hotArticles : []);
    }
    setOverviewError(results.some((result) => result.status === "rejected"));
    setOverviewLoading(false);
  }, []);

  /** 退出工作台：清除会话并回到登录页 */
  const handleLogout = async () => {
    try {
      const result=await fetch("/api/studio/logout", { method: "POST" });
      if (!result.ok) throw Error();
    } catch {
      setLogoutError(true);
      return;
    }
    router.replace("/studio/login");
    router.refresh();
  };

  useInitialLoad(loadOverview);
  useEffect(() => {
    window.addEventListener("focus", loadOverview);
    return () => window.removeEventListener("focus", loadOverview);
  }, [loadOverview]);

  useEffect(() => {
    if (!scheduled.length) return;
    const delay = Math.min(2147483647, Math.max(1000, Date.parse(scheduled[0].publishedAt) - Date.now() + 100));
    const timer = window.setTimeout(loadOverview, delay);
    return () => window.clearTimeout(timer);
  }, [scheduled, loadOverview]);

  const now = new Date();
  const rankings = [
    {title:"热门文章",tone:"bg-accent text-[#0d0d12]",options:articleOptions,sort:articleSort,change:setArticleSort,
      href:"/studio/ranking?sort="+articleSort,total:hotArticles.length+" 篇",
      entries:hotArticles.map(a=>({id:a.slug,title:a.title,kind:"article",s:a.stats,reactions:a.reactions}))},
    {title:"热门分享",tone:"bg-surface",options:shareOptions,sort:shareSort,change:setShareSort,
      href:"/studio/ranking?type=share&sort="+shareSort,total:shares.total+" 条",
      entries:shares.hot.map(a=>({id:a.id,title:a.title||"未命名分享",kind:a.kind,s:a.stats,reactions:[]}))}
  ];
  const publishedThisMonth = hotArticles.filter((a) => {
    const publishedAt = new Date(a.publishedAt);
    return (
      publishedAt.getFullYear() === now.getFullYear() &&
      publishedAt.getMonth() === now.getMonth()
    );
  }).length;

  const trendPoints = viewPoints.slice(-period);
  const trendTotal = trendPoints.reduce((sum, p) => sum + p.value, 0);
  const todayViews = viewPoints.at(-1)?.value ?? 0;
  const weekViews = viewPoints
    .slice(-7)
    .reduce((sum, p) => sum + p.value, 0);

  /* ---------- 写作节奏（近 18 周热力图） ---------- */
  const HEATMAP_DAYS = 126;
  const publishCountByDay = new Map<string, number>();
  for (const article of hotArticles) {
    const key = formatDayKey(new Date(article.publishedAt));
    publishCountByDay.set(key, (publishCountByDay.get(key) ?? 0) + 1);
  }
  const heatmapCells = Array.from({ length: HEATMAP_DAYS }, (_, index) => {
    const date = new Date(now);
    date.setHours(0, 0, 0, 0);
    date.setDate(date.getDate() - (HEATMAP_DAYS - 1 - index));
    const key = formatDayKey(date);
    return {
      key,
      label: `${date.getMonth() + 1}/${date.getDate()}`,
      count: publishCountByDay.get(key) ?? 0,
    };
  });
  // 热力图首列对齐周一（周一为 0）
  const firstHeatmapDay = new Date(now);
  firstHeatmapDay.setHours(0, 0, 0, 0);
  firstHeatmapDay.setDate(firstHeatmapDay.getDate() - (HEATMAP_DAYS - 1));
  const heatmapOffset = (firstHeatmapDay.getDay() + 6) % 7;

  const writingDays = [...publishCountByDay.keys()].sort();
  let longestStreak = 0;
  let runningStreak = 0;
  let previousTime: number | null = null;
  for (const key of writingDays) {
    const time = new Date(`${key}T00:00:00`).getTime();
    runningStreak =
      previousTime !== null && time - previousTime === 86_400_000
        ? runningStreak + 1
        : 1;
    longestStreak = Math.max(longestStreak, runningStreak);
    previousTime = time;
  }

  return (
    <div className="editorial-desk pb-10">
      {/* 顶部操作栏 */}
      <div className="flex flex-wrap items-center justify-between gap-4 mb-8">
        <div>
          <h1 className="studio-heading"><span className="marker-title">欢迎回来</span></h1>
          <p className="mt-4 text-base text-ink-soft">
            {formatDate(now)}
          </p>
        </div>
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setOverviewLoading(true);
              setOverviewError(false);
              void loadOverview();
            }}
            disabled={overviewLoading}
            className="studio-action"
          >
            <RefreshCw className="h-4 w-4" />
            {overviewLoading ? "刷新中" : "刷新"}
          </button>

          <button
            type="button"
            onClick={handleLogout}
            className="studio-action"
            title="退出登录"
          >
            <LogOut className="w-4 h-4" />
            退出
          </button>
        </div>
      </div>

      {logoutError && <p role="alert" className="mb-4 font-bold text-danger">退出失败，请检查网络后重试。</p>}
      <div className="daily-desk">
        <Link href="/studio/editor" className="write-entry"><FileText/><strong>写文章</strong></Link>
        <button className="post-entry" onClick={()=>{setComposing(true);setPublished("");quick.current?.showModal()}}><Share2/><strong>快速分享</strong></button>
        <Link href="/studio/library" className="library-entry bg-surface">
          <svg viewBox="2 2 24 24" fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M6 10a2 2 0 0 0-2 2v10a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2"/>
            <g>
              <rect x="9" y="4" width="14" height="15" rx="2"/>
              <circle cx="13" cy="8" r="1" fill="currentColor"/>
              <path d="M10 18l6-6a2 2 0 0 1 3 0l4 4"/>
            </g>
          </svg>
          <strong>素材库</strong>
        </Link>
      </div>
      <nav className="desk-tools">
        <Link href="/studio/articles"><FileText size={18}/>文章管理</Link>
        <Link href="/studio/media"><Share2 size={18}/>分享管理</Link>
        {scheduled[0]&&<Link href={"/studio/editor?slug="+encodeURIComponent(scheduled[0].slug)}>定时 · {scheduled[0].title.slice(0,16)}</Link>}
      </nav>
      <dialog ref={quick} className="quick-sheet" aria-label="快速分享" onCancel={event=>{if(posting)event.preventDefault()}}>
        <button disabled={posting} aria-label="收起快速分享" className="close-quick" onClick={()=>quick.current?.close()}><X/></button>
        {composing&&<Composer quick onBusy={setPosting} onPublished={message=>{quick.current?.close();setPublished(message);void loadOverview()}}/>}
      </dialog>
      {published&&<p role="status" className="mb-4 font-bold">{published}</p>}
      <DraftRecovery drafts={drafts} />
      {overviewError && (
        <p role="alert" className="mb-5 text-sm text-[var(--color-danger)]">
          部分工作台数据加载失败，显示的数据可能不完整，请刷新重试。
        </p>
      )}

      <div className="desk-primary mb-6 grid gap-5 lg:grid-cols-5">
        <section className="group flex min-w-0 flex-col rounded-2xl bg-surface p-6 lg:col-span-2">
          <SectionTitle icon={MessageSquare}>
            <Link href="/studio/messages" className="hover:text-primary">评论与消息</Link>
          </SectionTitle>
          <nav className="inbox-counts" aria-label="消息状态">
            {[
              {filter:"unread",label:"未读",count:inbox?.unread},
              {filter:"pending",label:"待回复",count:inbox?.pending},
              {filter:"review",label:"待审核",count:inbox?.held},
            ].map(({filter,label,count})=>(
              <Link key={filter} href={"/studio/messages?filter="+filter}>
                <strong>{count == null ? "—" : <ChangingCount value={count} /> }</strong>
                <span>{label}</span>
              </Link>
            ))}
          </nav>
          <ul className="mb-5 flex-1 space-y-3">
            {latest.map(c => (
              <li key={c.id} className="truncate">
                <div className="block truncate">
                  <strong className="mr-3">{c.nickname}</strong>{c.content}
                  <Link href={messageLink(c)} className="block truncate text-sm ui-text-action">{!c.articleSlug.startsWith("share:")&&"文章 · "}{c.articleTitle}</Link>
                </div>
              </li>
            ))}
            {!latest.length && <li className="opacity-70">{overviewLoading ? "加载中…" : "暂无访客留言"}</li>}
          </ul>
          <Link href="/studio/messages" className={detailLinkClass} aria-label="查看详情：消息">
            查看详情
          </Link>
        </section>

        <section className="flex min-w-0 flex-col rounded-2xl bg-[#0d0d12] p-6 text-mist lg:col-span-3">
          <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
            <Link href={"/studio/statistics?days="+period} className="flex items-center gap-2 font-display text-2xl font-black hover:text-accent">
              <UsersRound className="size-5 text-accent" />访问统计
            </Link>
            <label className="text-xs">
              <span className="sr-only">访问趋势时间范围</span>
              <select value={period} onChange={(event) => {
                const next = Number(event.target.value);
                if (next === 7 || next === 14 || next === 30) setPeriod(next);
              }} className="trend-period">
                <option value={7}>近 7 天</option>
                <option value={14}>近 14 天</option>
                <option value={30}>近 30 天</option>
              </select>
            </label>
          </div>
          <div className="flex flex-1 flex-col gap-6">
            <div className="trend-summary">
              <span className="font-display text-6xl font-black leading-none text-[var(--color-accent)]"><ChangingCount value={trendTotal} format /></span>
              <p className="mt-2 text-sm text-mist/70">近 {period} 天页面浏览</p>
              <p className="mt-1 text-xs text-mist/60">今日 {todayViews.toLocaleString()} · 近 7 天 {weekViews.toLocaleString()}</p>
            </div>
            <div className="flex min-w-0 flex-1 flex-col">
              <Sparkline points={trendPoints} period={period} />
              {trendPoints.length > 0 && (
                <div className="mt-1 flex justify-between text-xs text-mist/60">
                  <span>{trendPoints[0].label}</span>
                  <span>{trendPoints[trendPoints.length - 1].label}</span>
                </div>
              )}
            </div>
          </div>
          <Link href={"/studio/statistics?days="+period}
            className={detailLinkClass} aria-label="查看详情：访问统计">
            查看详情
          </Link>
        </section>
      </div>

      <div className="mb-3 text-right font-bold"><Link className="ui-text-action" href="/studio/ranking?type=all">综合热度总榜</Link></div>
      <div className="desk-rankings mb-6 grid items-start gap-5 md:grid-cols-2">
        {rankings.map(board=>{
          const rows=rankContent(board.entries,board.sort)
            .filter(item=>(item.s.views||item.s.plays)&&valueFor(item,board.sort)!==null).slice(0,5);
          return <section key={board.title} className={"min-w-0 p-6 "+board.tone}>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="font-display text-3xl font-black">{board.title}</h2>
              <Link className="text-sm font-bold ui-text-action" href={board.href}>全部统计 · {board.total}</Link>
            </div>
            <div className="flex flex-wrap gap-2 justify-between items-center mt-4 py-2 font-bold">
              近 30 天
              <select className="desk-sort" aria-label={board.title+"排序"} value={board.sort}
                onChange={e=>board.change(e.target.value as SortKey)}>
                {board.options.map(([key,label])=><option key={key} value={key}>{label}</option>)}
              </select>
            </div>
            {!rows.length&&<p className="py-5 font-bold">{overviewLoading?"加载中…":"暂无该指标的数据"}</p>}
            <MotionRows as="ol">{rows.map((item,i)=><li data-motion-id={item.id} key={item.id}>
              <Link href={board.href+"#"+encodeURIComponent(item.id)} className="flex items-center gap-3 py-3">
                <span className="font-display text-3xl text-print-accent">{String(i+1).padStart(2,"0")}</span>
                <span className="min-w-0 flex-1">
                  <strong className="block truncate text-lg">{item.title}</strong>
                  <ArticleReactions reactions={item.reactions}/>
                </span>
                <b className="text-xl tabular-nums">{displayMetric(valueFor(item,board.sort),board.sort)}</b>
              </Link>
            </li>)}</MotionRows>
          </section>
        })}
      </div>

      <div className="mb-6 grid gap-5 lg:grid-cols-[1.8fr_1fr]">
          <section className="min-w-0 bg-[#0d0d12] p-5 text-mist">
            <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
              <h2 className="font-display text-3xl font-black leading-[1.3]">写作节奏</h2>
              <span className="font-display text-6xl font-black leading-none text-accent">
                {heatmapCells.filter((cell) => cell.count > 0).length}
              </span>
              <span className="text-base font-black">天有更新</span>
              <span className="text-sm font-bold opacity-60">本月新增 {publishedThisMonth} 篇 · 近 18 周 · 最长连更 {longestStreak} 天</span>
            </div>
            <div className="mt-5">
              <WritingHeatmap cells={heatmapCells} offset={heatmapOffset} />
            </div>
          </section>
        <IntroCard aboutIntro={aboutIntro} />
      </div>
      <section className="desk-management">
        <h2 id="management-title">站点管理</h2>
        <nav className="management-links" aria-labelledby="management-title">
          <Link href="/studio/site"><span>站点设置<small>站点信息与首页置顶</small></span><SlidersHorizontal aria-hidden="true" /></Link>
          <Link href="/studio/mail"><span>邮件中心<small>通知模板与投递队列</small></span><Mail aria-hidden="true" /></Link>
          <Link href="/studio/readers?days=0"><span>访客管理<small>身份档案与禁言</small></span><UsersRound /></Link>
          <Link href="/studio/interactions"><span>互动管理<small>留言审核与防护规则</small></span><MessageSquareText /></Link>
          <Link href="/studio/security"><span>登录管理<small>动态验证码与登录记录</small></span><ShieldCheck aria-hidden="true" /></Link>
          <Link href="/studio/recycle"><span>回收站<small>恢复或永久删除内容</small></span><Trash2 aria-hidden="true" /></Link>
        </nav>
      </section>

    </div>
  );
}
