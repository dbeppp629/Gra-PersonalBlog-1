/**
 * 博主仪表盘（Client Component）
 * 由 app/studio/page.tsx 在服务端校验登录后渲染
 *
 * 顶部展示访问概览、定时文章、热门文章与最新评论，
 * 下方保留写作节奏、首页简介和活跃读者。
 */
"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Eye,
  FileText,
  LogOut,
  RefreshCw,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";
import type { Share } from "@/lib/server/shares";
import { RichTextEditor } from "@/components/editor/rich-text-editor";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import type { Article, Comment } from "@/lib/types";
import { formatDate, formatDayKey } from "@/lib/utils";

/** 评论 + 所属文章标题 */
interface ManagedComment extends Comment {
  articleTitle: string;
}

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

/** 热点文章 */
interface HotArticleItem {
  slug: string;
  title: string;
  views: number;
  comments: number;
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
function Sparkline({ points, period }: { points: ChartPoint[]; period: number }) {
  const W = 640;
  const H = 110;
  const PAD = 6;
  const max = Math.max(1, ...points.map((p) => p.value));
  const stepX = points.length > 1 ? (W - PAD * 2) / (points.length - 1) : 0;
  const coords = points.map(
    (point, index) =>
      [
        PAD + index * stepX,
        H - PAD - (point.value / max) * (H - PAD * 2),
      ] as const
  );
  const line = coords
    .map(
      ([x, y], index) =>
        `${index === 0 ? "M" : "L"}${x.toFixed(1)},${y.toFixed(1)}`
    )
    .join(" ");
  const area = points.length
    ? `${line} L${(PAD + stepX * (points.length - 1)).toFixed(1)},${H - PAD} L${PAD},${H - PAD} Z`
    : "";

  if (points.length === 0) {
    return (
      <div className="flex h-[110px] items-center justify-center text-xs text-[color:var(--color-ink-soft)]/50">
        暂无访问数据
      </div>
    );
  }

  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="h-[110px] w-full" preserveAspectRatio="none" role="img" aria-label={`近 ${period} 天访问趋势`}>
      {[0.25, 0.5, 0.75].map((fraction) => (
        <line key={fraction} x1={PAD} x2={W - PAD} y1={H * fraction} y2={H * fraction} stroke="#f3efe5" strokeOpacity="0.18" strokeWidth="0.5" />
      ))}
      <path d={area} fill="var(--color-accent)" opacity="0.14" />
      <path
        d={line}
        fill="none"
        stroke="var(--color-accent)"
        strokeWidth="3"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      {coords.map(([x, y], index) => (
        <circle
          key={index}
          cx={x}
          cy={y}
          r={2.5}
          fill="var(--color-accent)"
        >
          <title>{`${points[index].label}：${points[index].value} 次`}</title>
        </circle>
      ))}
    </svg>
  );
}

/** 热力图色阶：0 篇到 4 篇以上 */
const HEATMAP_LEVELS = [
  "bg-white/10",
  "bg-[#e6ff3d]/30",
  "bg-[#e6ff3d]/55",
  "bg-[#e6ff3d]/80",
  "bg-[#e6ff3d]",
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
          className={`rounded-full ${HEATMAP_LEVELS[Math.min(cell.count, HEATMAP_LEVELS.length - 1)]}`}
        />
      ))}
    </div>
  );
}

/** 仪表盘主页 */
export function DashboardContent() {
  const router = useRouter();
  const [articles, setArticles] = useState<Article[]>([]);
  const [drafts, setDrafts] = useState<DraftItem[]>([]);
  const [scheduled, setScheduled] = useState<ScheduledItem[]>([]);
  const [comments, setComments] = useState<ManagedComment[]>([]);
  const [viewPoints, setViewPoints] = useState<ChartPoint[]>([]);
  const [hotArticles, setHotArticles] = useState<HotArticleItem[]>([]);
  const [shares, setShares] = useState<Share[]>([]);
  const [period, setPeriod] = useState<7 | 14 | 30>(30);
  const [overviewLoading, setOverviewLoading] = useState(true);
  const [overviewError, setOverviewError] = useState(false);
  const overviewRequest = useRef(0);

  /** 当前正在页面内编辑的文章 slug（由文章列表或时间轴点击触发） */
  const [editSlug, setEditSlug] = useState<string | null>(null);
  /** 等待确认删除的文章（非空时显示确认弹窗） */
  const [pendingDelete, setPendingDelete] = useState<{
    slug: string;
    title: string;
  } | null>(null);

  /** 加载工作台全部概览数据 */
  const loadOverview = useCallback(async () => {
    const request = ++overviewRequest.current;
    setOverviewLoading(true);
    setOverviewError(false);
    const paths = ["/api/articles", "/api/drafts", "/api/comments/manage", "/api/studio/trends?granularity=day", "/api/shares"];
    const results = await Promise.allSettled(paths.map(async (path) => {
      const response = await fetch(path, { cache: "no-store" });
      if (!response.ok) throw new Error(`Failed to load ${path}`);
      return response.json();
    }));
    if (request !== overviewRequest.current) return;
    const [articleResult, draftResult, commentResult, trendResult, shareResult] = results;
    if (shareResult.status === "fulfilled") setShares(Array.isArray(shareResult.value.shares) ? shareResult.value.shares : []);
    if (articleResult.status === "fulfilled") setArticles(articleResult.value.articles ?? []);
    if (draftResult.status === "fulfilled") {
      setDrafts(Array.isArray(draftResult.value.drafts) ? draftResult.value.drafts : []);
      setScheduled(Array.isArray(draftResult.value.scheduled) ? draftResult.value.scheduled : []);
    }
    if (commentResult.status === "fulfilled") setComments(Array.isArray(commentResult.value.comments) ? commentResult.value.comments : []);
    if (trendResult.status === "fulfilled") {
      setViewPoints(Array.isArray(trendResult.value.views) ? trendResult.value.views : []);
      setHotArticles(Array.isArray(trendResult.value.hotArticles) ? trendResult.value.hotArticles : []);
    }
    setOverviewError(results.some((result) => result.status === "rejected"));
    setOverviewLoading(false);
  }, []);

  /** 退出工作台：清除会话并回到登录页 */
  const handleLogout = async () => {
    try {
      await fetch("/api/studio/logout", { method: "POST" });
    } finally {
      window.location.assign("/studio/login");
    }
  };

  useEffect(() => {
    loadOverview();
  }, [loadOverview]);

  useEffect(() => {
    if (!scheduled.length) return;
    const delay = Math.min(2147483647, Math.max(1000, Date.parse(scheduled[0].publishedAt) - Date.now() + 100));
    const timer = window.setTimeout(loadOverview, delay);
    return () => window.clearTimeout(timer);
  }, [scheduled, loadOverview]);

  // 监听右侧时间轴/搜索/标签发来的"打开文章"事件
  useEffect(() => {
    const handler = (e: Event) => {
      setEditSlug((e as CustomEvent<{ slug: string }>).detail.slug);
      // 滚动到编辑区域，让编辑窗口进入视野
      requestAnimationFrame(() => {
        document
          .getElementById("dashboard-editor")
          ?.scrollIntoView({ behavior: "smooth", block: "start" });
      });
    };
    window.addEventListener("moon:open-article", handler);
    return () => window.removeEventListener("moon:open-article", handler);
  }, []);

  // 向右侧时间轴同步当前编辑文章；关闭或删除当前文章后会自动取消高亮
  useEffect(() => {
    window.dispatchEvent(
      new CustomEvent("moon:editor-active-change", {
        detail: { slug: editSlug },
      })
    );
  }, [editSlug]);

  /**
   * 内联编辑保存：PUT 更新文章，成功后刷新列表并关闭编辑窗口
   */
  const handleInlineSave = async (
    title: string,
    content: string,
    tags: string[]
  ): Promise<boolean> => {
    if (!editSlug) return false;
    try {
      const res = await fetch(`/api/articles/${encodeURIComponent(editSlug)}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title, content, tags }),
      });
      if (!res.ok) return false;
      loadOverview();
      return true;
    } catch {
      return false;
    }
  };

  /**
   * 执行删除：调用 DELETE，成功后关闭编辑窗口并刷新列表
   * （确认交互由 ConfirmDialog 完成）
   */
  const performDelete = useCallback(
    async (slug: string) => {
      try {
        const res = await fetch(`/api/articles/${encodeURIComponent(slug)}`, {
          method: "DELETE",
        });
        if (!res.ok) {
          alert("删除失败，请重试");
          return;
        }
        // 若删除的正是当前编辑的文章，顺便关闭编辑窗口
        setEditSlug((cur) => (cur === slug ? null : cur));
        loadOverview();
        // 刷新服务端渲染的右侧时间轴/标签数据
        router.refresh();
      } catch {
        alert("网络错误，删除失败");
      }
    },
    [loadOverview, router]
  );

  // 监听右侧时间轴发来的"删除文章"事件：打开确认弹窗
  useEffect(() => {
    const handler = (e: Event) => {
      const { slug, title } = (
        e as CustomEvent<{ slug: string; title: string }>
      ).detail;
      setPendingDelete({ slug, title });
    };
    window.addEventListener("moon:delete-article", handler);
    return () => window.removeEventListener("moon:delete-article", handler);
  }, []);

  const now = new Date();
  const publishedArticles = articles.filter((article) => new Date(article.publishedAt) <= now);
  const totalViews = publishedArticles.reduce((sum, a) => sum + a.views, 0);
  const totalComments = comments.length;
  const publishedThisMonth = publishedArticles.filter((a) => {
    const publishedAt = new Date(a.publishedAt);
    return (
      publishedAt.getFullYear() === now.getFullYear() &&
      publishedAt.getMonth() === now.getMonth()
    );
  }).length;
  const commentsThisMonth = comments.filter((comment) => {
    const created = new Date(comment.createdAt);
    return (
      created.getFullYear() === now.getFullYear() &&
      created.getMonth() === now.getMonth()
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
  for (const article of publishedArticles) {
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

  /* ---------- 活跃读者（不含博主） ---------- */
  const readerMap = new Map<
    string,
    { nickname: string; count: number; latest: string }
  >();
  for (const comment of comments) {
    if (comment.isAuthor || comment.nickname === "博主") continue;
    const existing = readerMap.get(comment.nickname);
    if (existing) existing.count += 1;
    else
      readerMap.set(comment.nickname, {
        nickname: comment.nickname,
        count: 1,
        latest: comment.content,
      });
  }
  const topReaders = [...readerMap.values()]
    .sort((a, b) => b.count - a.count)
    .slice(0, 3);

  /** 正在编辑的文章对象 */
  const editingArticle = editSlug
    ? articles.find((a) => a.slug === editSlug) ?? null
    : null;

  return (
    <div className="pb-10">
      {/* 顶部操作栏 */}
      <div className="flex flex-wrap items-center justify-between gap-4 mb-8">
        <div>
          <h1 className="font-display text-6xl lg:text-8xl font-black leading-none tracking-tight">
            欢迎回来
          </h1>
          <p className="mt-4 text-base text-[color:var(--color-ink-soft)]/70">
            {formatDate(now)} · 今天也写点值得留下的东西
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={loadOverview}
            disabled={overviewLoading}
            className="flex items-center gap-2 rounded-full bg-[color:var(--color-line)]/25 px-5 py-2.5 text-sm font-bold transition-colors hover:text-[var(--color-primary)] disabled:opacity-50"
          >
            <RefreshCw className="h-4 w-4" />
            {overviewLoading ? "刷新中" : "刷新"}
          </button>
          <Link
            href="/studio/editor"
            className="flex items-center gap-2 px-6 py-2.5 rounded-full bg-[var(--color-accent)] text-[var(--color-onyx)] font-black hover:bg-[var(--color-accent-dark)] transition-colors"
          >
            <FileText className="w-4 h-4" />
            新建文章
          </Link>
          <Link
            href="/studio/media"
            className="flex items-center gap-2 px-6 py-2.5 rounded-full bg-[var(--color-accent)] text-[var(--color-onyx)] font-black hover:bg-[var(--color-accent-dark)] transition-colors"
          >
            <Sparkles className="w-4 h-4" />
            发布分享
          </Link>
          <button
            type="button"
            onClick={handleLogout}
            className="flex items-center gap-2 px-5 py-2.5 rounded-full bg-[color:var(--color-line)]/25 text-sm font-bold text-[color:var(--color-ink-soft)] hover:text-[var(--color-primary)] transition-colors"
            title="退出登录"
          >
            <LogOut className="w-4 h-4" />
            退出
          </button>
        </div>
      </div>

      {overviewError && (
        <p role="alert" className="mb-5 text-sm text-[var(--color-danger)]">
          部分工作台数据加载失败，显示的数据可能不完整，请刷新重试。
        </p>
      )}

      {/* 页面内编辑窗口：点击文章列表或右侧时间轴后在此打开 */}
      {editingArticle && (
        <section
          id="dashboard-editor"
          className="mb-8 scroll-mt-24"
        >
          <div className="ui-card p-5">
            <div className="flex items-center justify-between gap-3 mb-4">
              <div className="flex items-center gap-3 min-w-0">
                <span className="shrink-0 text-xs font-black text-[var(--color-primary)]">
                  正在编辑
                </span>
                <span className="text-sm font-medium truncate">
                  {editingArticle.title}
                </span>
                <Link
                  href={`/studio/preview/${encodeURIComponent(editingArticle.slug)}`}
                  className="shrink-0 text-xs text-[color:var(--color-ink-soft)]/60 hover:text-[var(--color-primary)] transition-colors"
                >
                  查看发布效果 →
                </Link>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {/* 删除文章：先弹确认窗口 */}
                <button
                  onClick={() =>
                    setPendingDelete({
                      slug: editingArticle.slug,
                      title: editingArticle.title,
                    })
                  }
                  className="p-1.5 rounded-full bg-[color:var(--color-line)]/25 text-[color:var(--color-ink-soft)]/60 hover:text-[var(--color-primary)] transition-colors"
                  title="删除文章"
                >
                  <Trash2 className="w-4 h-4" />
                </button>

                {/* 关闭编辑窗口 */}
                <button
                  onClick={() => setEditSlug(null)}
                  className="p-1.5 rounded-full bg-[color:var(--color-line)]/25 hover:text-[var(--color-primary)] transition-colors"
                  title="关闭编辑窗口"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* key=slug：切换文章时重挂载编辑器，保证载入对应内容与草稿 */}
            <RichTextEditor
              key={editingArticle.slug}
              initialTitle={editingArticle.title}
              initialContent={editingArticle.content}
              initialTags={editingArticle.tags}
              draftKey={editingArticle.slug}
              onSave={handleInlineSave}
            />
          </div>
        </section>
      )}

      {/* 数据概览：四个色块 */}
      <div className="mb-6 grid grid-cols-2 gap-4 lg:grid-cols-4">
        {[
          { label: "已发布文章", value: publishedArticles.length, hint: `本月新增 ${publishedThisMonth} 篇`, tone: "bg-[var(--color-accent)] text-[var(--color-onyx)]" },
          { label: "文章浏览量", value: totalViews.toLocaleString(), hint: "仅统计已发布文章", tone: "bg-[var(--color-onyx)] text-[#f3efe5]" },
          { label: "评论总数", value: totalComments, hint: `本月新增 ${commentsThisMonth} 条`, tone: "bg-[var(--color-primary)] text-[#f3efe5]" },
          { label: "待整理草稿", value: drafts.length, hint: "草稿自动保存", tone: "bg-[#f3efe5] text-[#0d0d12] ring-4 ring-inset ring-[#0d0d12]" },
        ].map((stat) => (
          <div key={stat.label} className={`p-5 ${stat.tone}`}>
            <p className="text-sm font-black">{stat.label}</p>
            <p className="mt-2 font-display text-5xl font-black leading-none">{stat.value}</p>
            <p className="mt-2 text-xs font-semibold opacity-70">{stat.hint}</p>
          </div>
        ))}
      </div>

      <div className="mb-6 grid grid-cols-1 gap-6 lg:grid-cols-3">
        <section className="bg-[var(--color-onyx)] p-5 text-[#f3efe5] lg:col-span-2">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <SectionTitle icon={Eye}>访问趋势</SectionTitle>
            <label className="text-xs">
              <span className="sr-only">访问趋势时间范围</span>
              <select value={period} onChange={(event) => {
                const next = Number(event.target.value);
                if (next === 7 || next === 14 || next === 30) setPeriod(next);
              }} className="rounded-sm bg-[#f3efe5]/12 px-3 py-1.5 text-sm text-[#f3efe5] [&>option]:text-[#0d0d12]">
                <option value={7}>近 7 天</option>
                <option value={14}>近 14 天</option>
                <option value={30}>近 30 天</option>
              </select>
            </label>
          </div>
          <div className="grid items-end gap-5 sm:grid-cols-[auto_1fr]">
            <div>
              <span className="font-display text-6xl font-black leading-none text-[var(--color-accent)]">{trendTotal.toLocaleString()}</span>
              <p className="mt-2 text-sm text-[#f3efe5]/70">近 {period} 天访问</p>
              <p className="mt-1 text-xs text-[#f3efe5]/60">今日 {todayViews.toLocaleString()} · 近 7 天 {weekViews.toLocaleString()}</p>
            </div>
            <div className="min-w-0">
              <Sparkline points={trendPoints} period={period} />
              {trendPoints.length > 0 && (
                <div className="mt-1 flex justify-between text-xs text-[#f3efe5]/60">
                  <span>{trendPoints[0].label}</span>
                  <span>{trendPoints[trendPoints.length - 1].label}</span>
                </div>
              )}
            </div>
          </div>
        </section>

        <section className="bg-[var(--color-accent)] p-5 text-[var(--color-onyx)]">
          <SectionTitle icon={Sparkles}>关于我</SectionTitle>
          <div className="flex items-baseline gap-3">
            <span className="font-display text-6xl font-black leading-none">{shares.length}</span>
            <span className="text-sm font-bold">条分享 · {shares.filter((s) => s.kind === "music").length} 首歌</span>
          </div>
          {shares.length > 0 && (
            <ul className="mt-4 space-y-1.5">
              {shares.slice(0, 3).map((s) => (
                <li key={s.id} className="truncate text-sm font-bold">{s.text || s.title}</li>
              ))}
            </ul>
          )}
          <Link href="/studio/media" className="mt-4 inline-block text-sm font-black underline underline-offset-4">发布 / 管理分享 →</Link>
        </section>
      </div>

      <div className="mb-8 grid grid-cols-1 gap-5 lg:grid-cols-5">
        <section className="bg-[var(--color-accent)] p-6 text-[#0d0d12] sm:p-8 lg:col-span-3">
          <h2 className="font-display text-4xl font-black leading-[1.3] sm:text-5xl">热门文章</h2>
          {hotArticles.length === 0 ? (
            <p className="py-5 text-sm font-bold">暂无文章数据</p>
          ) : (
            <ol className="mt-4">
              {hotArticles.map((item, index) => (
                <li key={item.slug} className="border-t-2 border-[#0d0d12]/80 first:border-t-0">
                  <Link href={`/studio/preview/${encodeURIComponent(item.slug)}`} className="group flex items-center gap-4 py-3">
                    <span className="font-display w-16 shrink-0 text-5xl font-black leading-none text-[#e83a1b]">{String(index + 1).padStart(2, "0")}</span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-lg font-black group-hover:underline">{item.title}</span>
                      <span className="block text-sm font-bold opacity-70">{item.views.toLocaleString()} 次浏览 · {item.comments} 条评论</span>
                    </span>
                  </Link>
                </li>
              ))}
            </ol>
          )}
        </section>

        <div className="grid gap-5 lg:col-span-2">
          <section className="bg-[#0d0d12] p-6 text-[#f3efe5] sm:p-8">
            <h2 className="font-display text-3xl font-black leading-[1.3]">最新评论</h2>
            {comments.length === 0 ? (
              <p className="py-4 text-sm font-bold opacity-70">暂无评论</p>
            ) : (
              <ul className="mt-3 space-y-3">
                {comments.slice(0, 3).map((comment) => (
                  <li key={comment.id} className="min-w-0">
                    <p className="line-clamp-2 text-lg font-black leading-snug">“{comment.content}”</p>
                    <p className="truncate text-sm font-bold opacity-60">— {comment.nickname} · {formatDate(new Date(comment.createdAt))}</p>
                  </li>
                ))}
              </ul>
            )}
            <Link href="/studio/messages" className="mt-4 inline-block rounded-full bg-[#e6ff3d] px-5 py-2 text-sm font-black text-[#0d0d12]">查看全部消息 →</Link>
          </section>

          <section className="bg-[#e83a1b] p-6 text-white sm:p-8">
            <h2 className="font-display text-3xl font-black leading-[1.3]">下一篇定时</h2>
            {scheduled[0] ? (
              <Link href={`/studio/editor?slug=${encodeURIComponent(scheduled[0].slug)}`} className="mt-2 block hover:underline">
                <p className="text-xl font-black">{scheduled[0].title}</p>
                <p className="mt-1 text-sm font-bold opacity-80">{new Date(scheduled[0].publishedAt).toLocaleString("zh-CN")}</p>
              </Link>
            ) : (
              <p className="mt-2 text-lg font-bold opacity-90">暂无定时发布的文章</p>
            )}
            <Link href="/studio/editor?drafts=1" className="mt-4 inline-block rounded-full bg-[#0d0d12] px-5 py-2 text-sm font-black text-[#f3efe5]">查看草稿箱 →</Link>
          </section>
        </div>
      </div>

      <section className="mb-8 bg-[#0d0d12] p-6 text-[#f3efe5] sm:p-8">
        <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
          <h2 className="font-display text-3xl font-black leading-[1.3]">写作节奏</h2>
          <span className="font-display text-6xl font-black leading-none text-[#e6ff3d]">
            {heatmapCells.filter((cell) => cell.count > 0).length}
          </span>
          <span className="text-base font-black">天有更新</span>
          <span className="text-sm font-bold opacity-60">近 18 周 · 最长连更 {longestStreak} 天</span>
        </div>
        <div className="mt-5">
          <WritingHeatmap cells={heatmapCells} offset={heatmapOffset} />
        </div>
      </section>

      <section className="mb-8">
        <h2 className="font-display text-3xl font-black leading-[1.3]">活跃读者</h2>
        {topReaders.length === 0 ? (
          <p className="py-3 text-sm font-bold opacity-60">还没有读者评论</p>
        ) : (
          <ul className="mt-3 flex flex-wrap gap-3">
            {topReaders.map((reader) => (
              <li key={reader.nickname} className="flex max-w-xs items-center gap-3 rounded-full bg-[var(--color-accent)] py-2 pl-2 pr-5 text-[#0d0d12]">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#0d0d12] text-base font-black text-[#e6ff3d]">
                  {reader.nickname.charAt(0).toUpperCase()}
                </span>
                <span className="min-w-0">
                  <span className="block truncate text-sm font-black">{reader.nickname} · {reader.count} 条评论</span>
                  <span className="block truncate text-xs font-bold opacity-70">“{reader.latest}”</span>
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* 删除确认弹窗 */}
      <ConfirmDialog
        open={!!pendingDelete}
        title="删除文章"
        description={
          pendingDelete
            ? `确定删除《${pendingDelete.title}》？删除后无法恢复。`
            : ""
        }
        onCancel={() => setPendingDelete(null)}
        onConfirm={() => {
          const target = pendingDelete;
          setPendingDelete(null);
          if (target) performDelete(target.slug);
        }}
      />
    </div>
  );
}
