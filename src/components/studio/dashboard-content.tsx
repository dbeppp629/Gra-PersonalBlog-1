/**
 * 博主仪表盘（Client Component）
 * 由 app/studio/page.tsx 在服务端校验登录后渲染
 *
 * 布局：
 * - 顶部问候与操作
 * - 四项核心指标卡片
 * - 内联编辑窗口（从文章列表或右侧时间轴打开）
 * - 主区：访问趋势 + 写作节奏
 * - 侧区：首页简介 + 活跃读者 + 热点文章
 */
"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Calendar,
  Eye,
  FileText,
  Flame,
  LogOut,
  MessageSquare,
  Pencil,
  Trash2,
  Users,
  X,
} from "lucide-react";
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

/** 指标卡片 */
function StatCard({
  icon: Icon,
  value,
  label,
  hint,
}: {
  icon: React.ComponentType<{ className?: string }>;
  value: string | number;
  label: string;
  hint?: string;
}) {
  return (
    <div className="ui-card p-4 lg:p-5">
      <div className="flex items-center gap-3">
        <div className="w-9 h-9 shrink-0 rounded-lg flex items-center justify-center bg-[var(--color-accent)]">
          <Icon className="w-4 h-4 text-[var(--color-onyx)]" />
        </div>
        <div className="min-w-0">
          <div className="text-2xl font-serif font-bold leading-tight">
            {value}
          </div>
          <div className="mt-0.5 text-[11px] text-[color:var(--color-ink-soft)]/60">
            {label}
          </div>
        </div>
      </div>
      {hint && (
        <p className="mt-3 pt-3 border-t border-[color:var(--color-line)] text-[11px] text-[color:var(--color-ink-soft)]/60">
          {hint}
        </p>
      )}
    </div>
  );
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
    <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
      <h2 className="flex items-center gap-2 text-[11px] uppercase tracking-[0.2em] font-bold">
        <Icon className="w-3.5 h-3.5 text-[var(--color-primary)]" />
        {children}
      </h2>
      {extra}
    </div>
  );
}

/** 近 14 天访问曲线（纯 SVG，紧凑版） */
function Sparkline({ points }: { points: ChartPoint[] }) {
  const W = 640;
  const H = 72;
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
      <div className="flex h-[72px] items-center justify-center text-xs text-[color:var(--color-ink-soft)]/50">
        暂无访问数据
      </div>
    );
  }

  return (
    <svg
      viewBox={`0 0 ${W} ${H}`}
      className="w-full h-[72px]"
      preserveAspectRatio="none"
      role="img"
      aria-label="近 14 天访问趋势"
    >
      <path d={area} fill="var(--color-primary)" opacity="0.08" />
      <path
        d={line}
        fill="none"
        stroke="var(--color-primary)"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      {coords.map(([x, y], index) => (
        <circle
          key={index}
          cx={x}
          cy={y}
          r={2}
          fill="var(--color-primary)"
        >
          <title>{`${points[index].label}：${points[index].value} 次`}</title>
        </circle>
      ))}
    </svg>
  );
}

/** 热力图色阶：0 篇到 4 篇以上 */
const HEATMAP_LEVELS = [
  "bg-[color:var(--color-line)]/40",
  "bg-[var(--color-accent)]/35",
  "bg-[var(--color-accent)]/65",
  "bg-[var(--color-accent)]",
  "bg-[var(--color-accent-dark)]",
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
      className="grid gap-1"
      style={{
        gridTemplateRows: "repeat(7, minmax(0, 1fr))",
        gridAutoFlow: "column",
      }}
      role="img"
      aria-label="近 18 周写作热力图"
    >
      {Array.from({ length: offset }).map((_, index) => (
        <span key={`pad-${index}`} />
      ))}
      {cells.map((cell) => (
        <span
          key={cell.key}
          title={`${cell.label}：${cell.count} 篇`}
          className={`h-2.5 w-2.5 rounded-[2px] ${
            HEATMAP_LEVELS[Math.min(cell.count, HEATMAP_LEVELS.length - 1)]
          }`}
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
  const [comments, setComments] = useState<ManagedComment[]>([]);
  const [viewPoints, setViewPoints] = useState<ChartPoint[]>([]);
  const [hotArticles, setHotArticles] = useState<HotArticleItem[]>([]);

  /** 首页简介：已保存内容 / 编辑中的草稿 / 长度限制 */
  const [intro, setIntro] = useState("");
  const [introDraft, setIntroDraft] = useState("");
  const [introMax, setIntroMax] = useState(300);
  const [introEditing, setIntroEditing] = useState(false);
  const [introSaving, setIntroSaving] = useState(false);
  const [introStatus, setIntroStatus] = useState<{
    type: "ok" | "error";
    text: string;
  } | null>(null);

  /** 当前正在页面内编辑的文章 slug（由文章列表或时间轴点击触发） */
  const [editSlug, setEditSlug] = useState<string | null>(null);
  /** 等待确认删除的文章（非空时显示确认弹窗） */
  const [pendingDelete, setPendingDelete] = useState<{
    slug: string;
    title: string;
  } | null>(null);
  /** 等待确认删除的草稿 key */
  const [pendingDraftDelete, setPendingDraftDelete] = useState<string | null>(null);

  /** 加载工作台全部概览数据 */
  const loadOverview = useCallback(() => {
    fetch("/api/articles", { cache: "no-store" })
      .then((res) => res.json())
      .then((data) => setArticles(data?.articles ?? []))
      .catch(() => {});

    fetch("/api/drafts", { cache: "no-store" })
      .then((res) => res.json())
      .then((data) => setDrafts(Array.isArray(data?.drafts) ? data.drafts : []))
      .catch(() => {});

    fetch("/api/comments/manage", { cache: "no-store" })
      .then((res) => res.json())
      .then((data) =>
        setComments(Array.isArray(data?.comments) ? data.comments : [])
      )
      .catch(() => {});

    fetch("/api/studio/trends?granularity=day", { cache: "no-store" })
      .then((res) => res.json())
      .then((data) => {
        setViewPoints(Array.isArray(data?.views) ? data.views : []);
        setHotArticles(
          Array.isArray(data?.hotArticles) ? data.hotArticles : []
        );
      })
      .catch(() => {});

    fetch("/api/studio/profile", { cache: "no-store" })
      .then((res) => res.json())
      .then((data) => {
        if (typeof data?.intro !== "string") return;
        setIntro(data.intro);
        setIntroDraft(data.intro);
        if (Number.isFinite(data?.maxLength)) {
          setIntroMax(Number(data.maxLength));
        }
      })
      .catch(() => {});
  }, []);

  /** 退出工作台：清除会话并回到登录页 */
  const handleLogout = async () => {
    try {
      await fetch("/api/studio/logout", { method: "POST" });
    } finally {
      window.location.assign("/studio/login");
    }
  };

  /** 保存首页简介（空内容会恢复默认文案） */
  const handleSaveIntro = async () => {
    if (introSaving) return;
    setIntroSaving(true);
    setIntroStatus(null);
    try {
      const res = await fetch("/api/studio/profile", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ intro: introDraft }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        setIntroStatus({
          type: "error",
          text:
            typeof data?.error === "string"
              ? data.error
              : "保存失败，请稍后重试",
        });
        return;
      }
      const saved = typeof data?.intro === "string" ? data.intro : introDraft;
      setIntro(saved);
      setIntroDraft(saved);
      setIntroEditing(false);
      setIntroStatus({ type: "ok", text: "已保存，首页简介已更新" });
    } catch {
      setIntroStatus({ type: "error", text: "网络错误，保存失败" });
    } finally {
      setIntroSaving(false);
    }
  };

  useEffect(() => {
    loadOverview();
  }, [loadOverview]);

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
  const totalViews = articles.reduce((sum, a) => sum + a.views, 0);
  const totalComments = articles.reduce((sum, a) => sum + a.commentCount, 0);
  const publishedThisMonth = articles.filter((a) => {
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

  const trendPoints = viewPoints.slice(-14);
  const trendTotal = trendPoints.reduce((sum, p) => sum + p.value, 0);
  const todayViews = trendPoints.at(-1)?.value ?? 0;
  const weekViews = trendPoints
    .slice(-7)
    .reduce((sum, p) => sum + p.value, 0);

  /* ---------- 写作节奏（近 18 周热力图） ---------- */
  const HEATMAP_DAYS = 126;
  const publishCountByDay = new Map<string, number>();
  for (const article of articles) {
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
          <h1 className="text-3xl lg:text-4xl font-serif font-bold">
            欢迎回来
          </h1>
          <p className="mt-1 text-xs text-[color:var(--color-ink-soft)]/60">
            {formatDate(now)} · 今天也写点值得留下的东西
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Link
            href="/studio/editor"
            className="flex items-center gap-2 px-4 py-2 rounded-lg bg-[var(--color-accent)] text-[var(--color-onyx)] font-semibold hover:bg-[var(--color-accent-dark)] transition-colors"
          >
            <FileText className="w-4 h-4" />
            新建文章
          </Link>
          <button
            type="button"
            onClick={handleLogout}
            className="flex items-center gap-2 px-3 py-2 rounded-lg border border-[color:var(--color-line)] text-sm font-semibold text-[color:var(--color-ink-soft)] hover:border-[var(--color-primary)] hover:text-[var(--color-primary)] transition-colors"
            title="退出登录"
          >
            <LogOut className="w-4 h-4" />
            退出
          </button>
        </div>
      </div>

      {/* 核心指标 */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-8">
        <StatCard
          icon={FileText}
          value={articles.length}
          label="文章总数"
          hint={`本月新增 ${publishedThisMonth} 篇`}
        />
        <StatCard
          icon={Eye}
          value={totalViews.toLocaleString()}
          label="总浏览量"
          hint={`今日 ${todayViews.toLocaleString()} 次`}
        />
        <StatCard
          icon={MessageSquare}
          value={totalComments}
          label="评论总数"
          hint={`本月新增 ${commentsThisMonth} 条`}
        />
        <StatCard
          icon={Calendar}
          value={drafts.length}
          label="待整理草稿"
          hint={
            drafts.length > 0 ? "草稿会自动保存" : "暂无未完成草稿"
          }
        />
      </div>

      {/* 页面内编辑窗口：点击文章列表或右侧时间轴后在此打开 */}
      {editingArticle && (
        <section
          id="dashboard-editor"
          className="mb-8 scroll-mt-24"
        >
          <div className="ui-card p-5">
            <div className="flex items-center justify-between gap-3 mb-4">
              <div className="flex items-center gap-3 min-w-0">
                <span className="shrink-0 text-[11px] uppercase tracking-[0.2em] font-bold text-[var(--color-primary)]">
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
                  className="p-1.5 rounded-lg border border-[color:var(--color-line)] text-[color:var(--color-ink-soft)]/60 hover:border-[var(--color-primary)] hover:text-[var(--color-primary)] transition-colors"
                  title="删除文章"
                >
                  <Trash2 className="w-4 h-4" />
                </button>

                {/* 关闭编辑窗口 */}
                <button
                  onClick={() => setEditSlug(null)}
                  className="p-1.5 rounded-lg border border-[color:var(--color-line)] hover:border-[var(--color-primary)] hover:text-[var(--color-primary)] transition-colors"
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

      {/* 主区 + 侧区 */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 space-y-6">
          {/* 访问趋势（紧凑） */}
          <section className="ui-card p-5">
            <SectionTitle icon={Eye}>访问趋势</SectionTitle>
            <div className="flex flex-wrap items-end justify-between gap-4 mb-2">
              <div className="flex items-baseline gap-2">
                <span className="text-3xl font-serif font-bold">
                  {trendTotal.toLocaleString()}
                </span>
                <span className="text-[11px] text-[color:var(--color-ink-soft)]/60">
                  近 14 天访问
                </span>
              </div>
              <div className="flex items-center gap-6">
                <div>
                  <div className="text-lg font-bold leading-tight">
                    {todayViews.toLocaleString()}
                  </div>
                  <div className="text-[11px] text-[color:var(--color-ink-soft)]/60">
                    今日
                  </div>
                </div>
                <div>
                  <div className="text-lg font-bold leading-tight">
                    {weekViews.toLocaleString()}
                  </div>
                  <div className="text-[11px] text-[color:var(--color-ink-soft)]/60">
                    近 7 天
                  </div>
                </div>
              </div>
            </div>
            <Sparkline points={trendPoints} />
          </section>

          {/* 写作节奏：近 18 周热力图 */}
          <section className="ui-card p-5">
            <SectionTitle icon={Calendar}>写作节奏</SectionTitle>
            <div className="flex flex-wrap items-center gap-6">
              <div className="shrink-0">
                <div className="flex items-baseline gap-1.5">
                  <span className="text-2xl font-serif font-bold">
                    {writingDays.length}
                  </span>
                  <span className="text-[11px] text-[color:var(--color-ink-soft)]/60">
                    天有更新
                  </span>
                </div>
                <p className="mt-1 text-[11px] text-[color:var(--color-ink-soft)]/60">
                  近 18 周 · 最长连更 {longestStreak} 天
                </p>
              </div>
              <div className="ml-auto">
                <WritingHeatmap cells={heatmapCells} offset={heatmapOffset} />
                <div className="mt-2 flex items-center justify-end gap-1 text-[10px] text-[color:var(--color-ink-soft)]/50">
                  <span className="mr-1">少</span>
                  {HEATMAP_LEVELS.map((level) => (
                    <span
                      key={level}
                      className={`h-2 w-2 rounded-[2px] ${level}`}
                    />
                  ))}
                  <span className="ml-1">多</span>
                </div>
              </div>
            </div>
          </section>
        </div>

        <div className="space-y-6">
          {/* 首页简介：就地编辑 */}
          <section className="ui-card p-5">
            <SectionTitle
              icon={Pencil}
              extra={
                !introEditing ? (
                  <button
                    type="button"
                    onClick={() => {
                      setIntroDraft(intro);
                      setIntroStatus(null);
                      setIntroEditing(true);
                    }}
                    className="inline-flex items-center gap-1 text-[11px] text-[color:var(--color-ink-soft)]/60 transition-colors hover:text-[var(--color-primary)]"
                  >
                    <Pencil className="w-3 h-3" />
                    编辑
                  </button>
                ) : undefined
              }
            >
              首页简介
            </SectionTitle>

            {introEditing ? (
              <div>
                <textarea
                  value={introDraft}
                  onChange={(event) => setIntroDraft(event.target.value)}
                  rows={5}
                  maxLength={introMax}
                  placeholder="用一两句话介绍自己和这个博客…"
                  className="w-full resize-y rounded-lg border border-[color:var(--color-line)] bg-transparent p-3 text-sm leading-relaxed outline-none transition-colors focus:border-[var(--color-primary)]"
                />
                <div className="mt-2 flex items-center justify-between gap-3">
                  <span
                    className={`text-[11px] tabular-nums ${
                      introDraft.length >= introMax
                        ? "text-[var(--color-danger)]"
                        : "text-[color:var(--color-ink-soft)]/50"
                    }`}
                  >
                    {introDraft.length}/{introMax}
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setIntroEditing(false);
                        setIntroDraft(intro);
                        setIntroStatus(null);
                      }}
                      className="rounded-lg border border-[color:var(--color-line)] px-3 py-1.5 text-xs transition-colors hover:border-[var(--color-primary)] hover:text-[var(--color-primary)]"
                    >
                      取消
                    </button>
                    <button
                      type="button"
                      onClick={handleSaveIntro}
                      disabled={introSaving}
                      className="rounded-lg bg-[var(--color-accent)] px-3 py-1.5 text-xs font-semibold text-[var(--color-onyx)] transition-colors hover:bg-[var(--color-accent-dark)] disabled:opacity-50"
                    >
                      {introSaving ? "保存中…" : "保存"}
                    </button>
                  </div>
                </div>
                <p className="mt-1.5 text-[11px] text-[color:var(--color-ink-soft)]/45">
                  留空保存可恢复默认文案
                </p>
              </div>
            ) : (
              <p className="whitespace-pre-line text-sm leading-relaxed text-[color:var(--color-ink-soft)]/80">
                {intro || "还没有简介"}
              </p>
            )}

            {introStatus && (
              <p
                role="status"
                aria-live="polite"
                className={`mt-2 text-[11px] ${
                  introStatus.type === "ok"
                    ? "text-[var(--color-primary)]"
                    : "text-[var(--color-danger)]"
                }`}
              >
                {introStatus.text}
              </p>
            )}
          </section>

          {/* 活跃读者 */}
          <section className="ui-card p-5">
            <SectionTitle icon={Users}>活跃读者</SectionTitle>
            {topReaders.length === 0 ? (
              <p className="py-4 text-center text-xs text-[color:var(--color-ink-soft)]/60">
                还没有读者评论
              </p>
            ) : (
              <ul className="divide-y divide-[color:var(--color-line)] border-t border-[color:var(--color-line)]">
                {topReaders.map((reader, index) => (
                  <li
                    key={reader.nickname}
                    className="flex items-center gap-3 py-2.5"
                  >
                    <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[var(--color-accent)] text-xs font-bold text-[var(--color-onyx)]">
                      {reader.nickname.charAt(0).toUpperCase()}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <span className="truncate text-sm font-medium">
                          {reader.nickname}
                        </span>
                        <span className="shrink-0 text-[11px] text-[color:var(--color-ink-soft)]/50">
                          {reader.count} 条评论
                        </span>
                      </div>
                      <p className="mt-0.5 truncate text-[11px] text-[color:var(--color-ink-soft)]/60">
                        “{reader.latest}”
                      </p>
                    </div>
                    <span className="shrink-0 text-[11px] tabular-nums text-[color:var(--color-ink-soft)]/40">
                      #0{index + 1}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>

          {/* 热点文章 */}
          <section className="ui-card p-5">
            <SectionTitle icon={Flame}>热点文章</SectionTitle>
            {hotArticles.length === 0 ? (
              <p className="py-4 text-center text-xs text-[color:var(--color-ink-soft)]/60">
                暂无数据
              </p>
            ) : (
              <ol className="divide-y divide-[color:var(--color-line)] border-t border-[color:var(--color-line)]">
                {hotArticles.map((item, index) => (
                  <li key={item.slug}>
                    <Link
                      href={`/studio/preview/${encodeURIComponent(item.slug)}`}
                      className="flex items-center gap-3 py-2.5 group"
                    >
                      <span className="w-5 shrink-0 text-[11px] tabular-nums text-[color:var(--color-ink-soft)]/40">
                        {String(index + 1).padStart(2, "0")}
                      </span>
                      <span
                        className="min-w-0 flex-1 truncate text-xs text-[color:var(--color-ink-soft)]/80 transition-colors group-hover:text-[var(--color-primary)]"
                        title={item.title}
                      >
                        {item.title}
                      </span>
                      <span className="flex shrink-0 items-center gap-1 text-[11px] text-[color:var(--color-ink-soft)]/60">
                        <Eye className="w-3 h-3" />
                        {item.views.toLocaleString()}
                      </span>
                    </Link>
                  </li>
                ))}
              </ol>
            )}
          </section>
        </div>
      </div>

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
