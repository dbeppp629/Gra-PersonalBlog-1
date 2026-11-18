/**
 * 文章星图（Canvas 3D 投影）
 *
 * - 节点：文章，分布在球面上，大小随浏览量
 * - 连线：共享标签的文章，共享越多连线越明显
 * - 交互：拖动旋转、滚轮缩放、悬停高亮标题、点击进入文章
 * - 无第三方依赖，颜色跟随主题
 */
"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { X } from "lucide-react";

export interface StarArticle {
  slug: string;
  title: string;
  tags: string[];
  views: number;
  publishedAt: string;
}

interface StarNode {
  x: number;
  y: number;
  z: number;
  article: StarArticle;
  color: string;
  size: number;
}

interface StarEdge {
  a: number;
  b: number;
  weight: number;
}

interface Projected {
  x: number;
  y: number;
  depth: number;
  scale: number;
}

const PALETTE = [
  "#ff5b4e",
  "#f5c518",
  "#2f6fed",
  "#2fa36b",
  "#8b5cf6",
  "#e07a5f",
  "#0ea5e9",
];

/** 背景轨道圆：三个正交大圆，提供空间参照 */
const ORBIT_RINGS: [number, number, number][][] = [0, 1, 2].map((axis) => {
  const points: [number, number, number][] = [];
  for (let i = 0; i <= 72; i++) {
    const angle = (Math.PI * 2 * i) / 72;
    const value = Math.cos(angle) * 1.25;
    const other = Math.sin(angle) * 1.25;
    const point: [number, number, number] =
      axis === 0 ? [value, other, 0] : axis === 1 ? [value, 0, other] : [0, value, other];
    points.push(point);
  }
  return points;
});

/** 把文章排布到斐波那契球面上 */
function buildGraph(articles: StarArticle[]): {
  nodes: StarNode[];
  edges: StarEdge[];
} {
  const count = articles.length;
  const golden = Math.PI * (3 - Math.sqrt(5));
  const nodes = articles.map((article, index) => {
    const y = count <= 1 ? 0 : 1 - (index / (count - 1)) * 2;
    const radius = Math.sqrt(Math.max(0, 1 - y * y));
    const theta = golden * index;
    // 轻微半径扰动，避免所有节点都贴在完美球面上
    const jitter = 0.92 + ((index * 37) % 40) / 250;
    return {
      x: Math.cos(theta) * radius * jitter,
      y: y * jitter,
      z: Math.sin(theta) * radius * jitter,
      article,
      color: PALETTE[index % PALETTE.length],
      size: 4.5 + Math.min(5.5, Math.log10(article.views + 10) * 2.2),
    } satisfies StarNode;
  });

  const edges: StarEdge[] = [];
  for (let a = 0; a < nodes.length; a++) {
    for (let b = a + 1; b < nodes.length; b++) {
      const shared = nodes[a].article.tags.filter((tag) =>
        nodes[b].article.tags.includes(tag)
      ).length;
      if (shared > 0) edges.push({ a, b, weight: shared });
    }
  }
  return { nodes, edges };
}

/** 读取当前主题色（Canvas 需要具体颜色值） */
function readThemeColors() {
  const styles = getComputedStyle(document.documentElement);
  const pick = (name: string, fallback: string) =>
    styles.getPropertyValue(name).trim() || fallback;
  return {
    ink: pick("--color-ink", "#1d1b16"),
    line: pick("--color-line", "#d8d4c8"),
    paper: pick("--color-paper", "#faf7ef"),
    primary: pick("--color-primary", "#ff5b4e"),
  };
}

export function ArticleStarMap({ articles }: { articles: StarArticle[] }) {
  const router = useRouter();
  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  /** 当前聚焦的文章 slug（Canvas 内读取，避免重启动画） */
  const focusRef = useRef<string | null>(null);
  const [activeTag, setActiveTag] = useState<string | null>(null);
  const [focusedSlug, setFocusedSlug] = useState<string | null>(null);

  /** 标签与文章数（按数量倒序） */
  const tagCounts = new Map<string, number>();
  for (const article of articles) {
    for (const tag of article.tags) {
      tagCounts.set(tag, (tagCounts.get(tag) ?? 0) + 1);
    }
  }
  const tagList = [...tagCounts.entries()].sort((a, b) => b[1] - a[1]);
  const visibleArticles = activeTag
    ? articles.filter((article) => article.tags.includes(activeTag))
    : articles;
  const focusedArticle = focusedSlug
    ? articles.find((article) => article.slug === focusedSlug)
    : null;

  useEffect(() => {
    const wrap = wrapRef.current;
    const canvas = canvasRef.current;
    if (!wrap || !canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    focusRef.current = null;
    const source = activeTag
      ? articles.filter((article) => article.tags.includes(activeTag))
      : articles;
    const { nodes, edges } = buildGraph(source);
    /** 邻接表：用于悬停/聚焦时高亮关联文章 */
    const adjacency = new Map<number, Set<number>>();
    for (const edge of edges) {
      if (!adjacency.has(edge.a)) adjacency.set(edge.a, new Set());
      if (!adjacency.has(edge.b)) adjacency.set(edge.b, new Set());
      adjacency.get(edge.a)!.add(edge.b);
      adjacency.get(edge.b)!.add(edge.a);
    }
    const colorsRef = { current: readThemeColors() };
    const reduceMotion = window.matchMedia(
      "(prefers-reduced-motion: reduce)"
    ).matches;

    const view = {
      yaw: 0.45,
      pitch: -0.12,
      distance: 3.0,
      dragging: false,
      lastX: 0,
      lastY: 0,
      moved: 0,
      hover: -1,
      pointer: { x: -999, y: -999 },
    };

    let width = 0;
    let height = 0;
    let dpr = 1;
    let frame = 0;
    let lastTime = performance.now();

    const resize = () => {
      const rect = wrap.getBoundingClientRect();
      width = rect.width;
      height = rect.height;
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
    };

    /** 三维 → 二维透视投影 */
    const project = (x: number, y: number, z: number): Projected | null => {
      const cosY = Math.cos(view.yaw);
      const sinY = Math.sin(view.yaw);
      let px = x * cosY - z * sinY;
      let pz = x * sinY + z * cosY;
      const cosX = Math.cos(view.pitch);
      const sinX = Math.sin(view.pitch);
      const py = y * cosX - pz * sinX;
      pz = y * sinX + pz * cosX;

      const depth = pz + view.distance;
      if (depth <= 0.2) return null;
      const scale = (Math.min(width, height) * 0.58) / depth;
      return {
        x: width / 2 + px * scale,
        y: height / 2 - py * scale,
        depth,
        scale,
      };
    };

    const drawLabel = (text: string, x: number, y: number) => {
      const colors = colorsRef.current;
      const paddingX = 9;
      const paddingY = 5;
      ctx.font = "600 12px system-ui, -apple-system, sans-serif";
      const maxWidth = Math.min(220, width * 0.6);
      let label = text;
      while (ctx.measureText(label).width > maxWidth && label.length > 4) {
        label = `${label.slice(0, -2)}…`;
      }
      const textWidth = ctx.measureText(label).width;
      const boxWidth = textWidth + paddingX * 2;
      const boxHeight = 24;
      const boxX = Math.min(
        Math.max(8, x + 14),
        width - boxWidth - 8
      );
      const boxY = Math.min(Math.max(8, y - boxHeight / 2), height - boxHeight - 8);

      ctx.globalAlpha = 1;
      ctx.fillStyle = colors.paper;
      ctx.strokeStyle = colors.line;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.roundRect(boxX, boxY, boxWidth, boxHeight, 7);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = colors.ink;
      ctx.textAlign = "left";
      ctx.textBaseline = "middle";
      ctx.fillText(label, boxX + paddingX, boxY + boxHeight / 2 + 0.5);
    };

    const draw = (now: number) => {
      const dt = Math.min(48, now - lastTime);
      lastTime = now;
      if (!reduceMotion && !view.dragging) view.yaw += dt * 0.00006;

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, width, height);
      const colors = colorsRef.current;

      // 轨道圆
      ctx.lineWidth = 1;
      for (const ring of ORBIT_RINGS) {
        ctx.beginPath();
        let started = false;
        for (const [x, y, z] of ring) {
          const p = project(x, y, z);
          if (!p) {
            started = false;
            continue;
          }
          if (!started) {
            ctx.moveTo(p.x, p.y);
            started = true;
          } else {
            ctx.lineTo(p.x, p.y);
          }
        }
        ctx.globalAlpha = 0.16;
        ctx.strokeStyle = colors.line;
        ctx.stroke();
      }

      // 计算投影与悬停目标（取最靠前且距离足够近的节点）
      const projected = nodes.map((node) => project(node.x, node.y, node.z));
      view.hover = -1;
      let best = Infinity;
      projected.forEach((p, index) => {
        if (!p) return;
        const dx = p.x - view.pointer.x;
        const dy = p.y - view.pointer.y;
        const distance = Math.hypot(dx, dy);
        const hitRadius = Math.max(9, nodes[index].size * (2.6 / p.depth));
        if (distance <= hitRadius && p.depth < best) {
          best = p.depth;
          view.hover = index;
        }
      });

      // focusIndex：被锁定的星（永久保留，不参与 hover 竞争）
      // activeIndex：当前"视觉焦点"——hover 优先，无 hover 时回退到 focus
      const focusIndex = focusRef.current
        ? nodes.findIndex((node) => node.article.slug === focusRef.current)
        : -1;
      const hoverIndex = view.hover;
      const activeIndex = hoverIndex >= 0 ? hoverIndex : focusIndex;
      const hasActive = activeIndex >= 0;
      const neighbors = hasActive ? adjacency.get(activeIndex) : undefined;

      // 连线：高亮 active 关联边，其余淡出（focus 关联边保留中等亮度）
      for (const edge of edges) {
        const pa = projected[edge.a];
        const pb = projected[edge.b];
        if (!pa || !pb) continue;

        const depth = (pa.depth + pb.depth) / 2;
        const baseAlpha =
          Math.max(0.05, Math.min(0.28, 0.55 / depth)) *
          Math.min(2, edge.weight);
        const activeIncident =
          hasActive && (edge.a === activeIndex || edge.b === activeIndex);
        const focusIncident =
          focusIndex >= 0 && (edge.a === focusIndex || edge.b === focusIndex);

        let alpha = baseAlpha;
        if (activeIncident) {
          alpha = Math.max(baseAlpha, 0.6);
        } else if (hasActive) {
          // focus 关联的边保留一点亮度，其余彻底淡出
          alpha = focusIncident ? baseAlpha * 0.4 : 0.03;
        }

        ctx.globalAlpha = alpha;
        ctx.strokeStyle = colors.primary;
        ctx.lineWidth =
          Math.min(2, 0.6 + edge.weight * 0.4) * (activeIncident ? 1.4 : 1);
        ctx.beginPath();
        ctx.moveTo(pa.x, pa.y);
        ctx.lineTo(pb.x, pb.y);
        ctx.stroke();
      }

      // 节点：远到近绘制，近处更亮更大
      const order = nodes
        .map((_, index) => index)
        .sort((i, j) => (projected[j]?.depth ?? 0) - (projected[i]?.depth ?? 0));

      for (const index of order) {
        const p = projected[index];
        if (!p) continue;
        const node = nodes[index];
        const depthFactor = Math.max(0.45, Math.min(1.35, 3.4 / p.depth));
        const isActive = activeIndex === index;
        const isFocusedNode = focusIndex === index;
        const isNeighbor = neighbors?.has(index) ?? false;
        const baseRadius = Math.max(2, node.size * depthFactor);
        const radius = isActive || isFocusedNode ? baseRadius * 1.35 : baseRadius;

        const depthAlpha = Math.max(0.35, Math.min(1, 1.25 - p.depth * 0.18));
        ctx.globalAlpha = hasActive
          ? isActive
            ? 1
            : isNeighbor
              ? 0.95
              : isFocusedNode
                ? Math.max(depthAlpha, 0.5)
                : 0.14
          : depthAlpha;
        ctx.beginPath();
        ctx.fillStyle = node.color;
        ctx.arc(p.x, p.y, radius, 0, Math.PI * 2);
        ctx.fill();

        // 外圈：hover 或 focus 的星都画，hover 的稍浅以示区别
        if (isActive || isFocusedNode) {
          const isHoverOnly = isActive && !isFocusedNode;
          ctx.globalAlpha = isHoverOnly ? 0.9 : 1;
          ctx.strokeStyle = colors.ink;
          ctx.lineWidth = isHoverOnly ? 1.5 : 2;
          ctx.beginPath();
          ctx.arc(p.x, p.y, radius + 4, 0, Math.PI * 2);
          ctx.stroke();
        }
      }

      // 标题气泡最后画，保证在最上层（hover 优先，无 hover 时画 focus）
      if (hasActive) {
        const p = projected[activeIndex];
        if (p) {
          const isHoverOnly = hoverIndex >= 0 && hoverIndex !== focusIndex;
          ctx.globalAlpha = isHoverOnly ? 0.95 : 1;
          drawLabel(nodes[activeIndex].article.title, p.x, p.y);
        }
      }

      ctx.globalAlpha = 1;
      canvas.style.cursor = view.hover >= 0 ? "pointer" : view.dragging ? "grabbing" : "grab";
      frame = requestAnimationFrame(draw);
    };

    /* ---------- 交互 ---------- */
    const onPointerDown = (event: PointerEvent) => {
      view.dragging = true;
      view.moved = 0;
      view.lastX = event.clientX;
      view.lastY = event.clientY;
      canvas.setPointerCapture(event.pointerId);
    };

    const onPointerMove = (event: PointerEvent) => {
      const rect = canvas.getBoundingClientRect();
      view.pointer = {
        x: event.clientX - rect.left,
        y: event.clientY - rect.top,
      };
      if (!view.dragging) return;
      const dx = event.clientX - view.lastX;
      const dy = event.clientY - view.lastY;
      view.lastX = event.clientX;
      view.lastY = event.clientY;
      view.moved += Math.abs(dx) + Math.abs(dy);
      view.yaw += dx * 0.006;
      view.pitch = Math.max(-1.15, Math.min(1.15, view.pitch - dy * 0.006));
    };

    const onPointerUp = (event: PointerEvent) => {
      const wasDragging = view.dragging;
      view.dragging = false;
      if (canvas.hasPointerCapture(event.pointerId)) {
        canvas.releasePointerCapture(event.pointerId);
      }
      if (!wasDragging || view.moved >= 8) return;

      if (view.hover >= 0) {
        const slug = nodes[view.hover].article.slug;
        if (focusRef.current === slug) {
          // 再次点击同一颗星：取消聚焦
          focusRef.current = null;
          setFocusedSlug(null);
        } else {
          focusRef.current = slug;
          setFocusedSlug(slug);
          view.distance = Math.min(view.distance, 2.0);
        }
      } else if (focusRef.current) {
        // 点击空白处：取消聚焦
        focusRef.current = null;
        setFocusedSlug(null);
      }
    };

    const onPointerLeave = () => {
      view.pointer = { x: -999, y: -999 };
      view.dragging = false;
    };

    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      view.distance = Math.max(
        1.4,
        Math.min(6.5, view.distance + event.deltaY * 0.0015)
      );
    };

    const resizeObserver = new ResizeObserver(resize);
    resizeObserver.observe(wrap);
    resize();
    canvas.addEventListener("pointerdown", onPointerDown);
    canvas.addEventListener("pointermove", onPointerMove);
    canvas.addEventListener("pointerup", onPointerUp);
    canvas.addEventListener("pointercancel", onPointerLeave);
    canvas.addEventListener("pointerleave", onPointerLeave);
    canvas.addEventListener("wheel", onWheel, { passive: false });

    // 主题切换时更新颜色
    const themeObserver = new MutationObserver(() => {
      colorsRef.current = readThemeColors();
    });
    themeObserver.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["class"],
    });

    frame = requestAnimationFrame(draw);

    return () => {
      cancelAnimationFrame(frame);
      resizeObserver.disconnect();
      themeObserver.disconnect();
      canvas.removeEventListener("pointerdown", onPointerDown);
      canvas.removeEventListener("pointermove", onPointerMove);
      canvas.removeEventListener("pointerup", onPointerUp);
      canvas.removeEventListener("pointercancel", onPointerLeave);
      canvas.removeEventListener("pointerleave", onPointerLeave);
      canvas.removeEventListener("wheel", onWheel);
    };
  }, [articles, activeTag]);

  const clearFocus = () => {
    focusRef.current = null;
    setFocusedSlug(null);
  };

  const selectTag = (tag: string | null) => {
    setActiveTag(tag);
    clearFocus();
  };

  return (
    <div>
      {/* 标签筛选 */}
      <div className="mb-4 flex flex-wrap gap-2" role="group" aria-label="按标签筛选">
        <button
          type="button"
          onClick={() => selectTag(null)}
          aria-pressed={activeTag === null}
          className={`rounded-full border px-3 py-1 text-xs transition-colors ${
            activeTag === null
              ? "border-[var(--color-primary)] bg-[var(--color-primary)] font-semibold text-white"
              : "border-[color:var(--color-line)] text-[color:var(--color-ink-soft)]/75 hover:border-[var(--color-primary)]/50 hover:text-[var(--color-primary)]"
          }`}
        >
          全部
          <span className="ml-1.5 opacity-60">{articles.length}</span>
        </button>
        {tagList.map(([tag, count]) => {
          const active = activeTag === tag;
          return (
            <button
              key={tag}
              type="button"
              onClick={() => selectTag(active ? null : tag)}
              aria-pressed={active}
              className={`rounded-full border px-3 py-1 text-xs transition-colors ${
                active
                  ? "border-[var(--color-primary)] bg-[var(--color-primary)] font-semibold text-white"
                  : "border-[color:var(--color-line)] text-[color:var(--color-ink-soft)]/75 hover:border-[var(--color-primary)]/50 hover:text-[var(--color-primary)]"
              }`}
            >
              {tag}
              <span className="ml-1.5 opacity-60">{count}</span>
            </button>
          );
        })}
      </div>

      <div
        ref={wrapRef}
        className="relative h-[56vh] min-h-[420px] w-full overflow-hidden rounded-xl border border-[color:var(--color-line)] bg-[color:var(--color-paper)]"
      >
        <canvas
          ref={canvasRef}
          role="img"
          aria-label="文章星图：拖动旋转，滚轮缩放，点击星星聚焦并查看详情"
          className="block h-full w-full touch-none select-none"
        />

        {/* 聚焦详情卡片 */}
        {focusedArticle && (
          <div className="absolute bottom-4 left-4 z-10 w-[min(320px,calc(100%-2rem))] rounded-lg border border-[color:var(--color-line)] bg-[color:var(--color-paper)] p-4 shadow-lg">
            <div className="flex items-start justify-between gap-3">
              <p className="font-serif text-sm font-bold leading-snug">
                {focusedArticle.title}
              </p>
              <button
                type="button"
                onClick={clearFocus}
                aria-label="取消聚焦"
                className="shrink-0 rounded p-0.5 text-[color:var(--color-ink-soft)]/60 hover:text-[var(--color-primary)]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {focusedArticle.tags.length > 0 && (
              <div className="mt-2 flex flex-wrap gap-1.5">
                {focusedArticle.tags.map((tag) => (
                  <span
                    key={tag}
                    className="rounded-full border border-[color:var(--color-line)] px-2 py-0.5 text-[11px] text-[color:var(--color-ink-soft)]/70"
                  >
                    {tag}
                  </span>
                ))}
              </div>
            )}

            <p className="mt-2 text-[11px] text-[color:var(--color-ink-soft)]/55">
              {focusedArticle.publishedAt.slice(0, 10)} · {focusedArticle.views} 次浏览
            </p>

            <div className="mt-3 flex items-center gap-2">
              <button
                type="button"
                onClick={() =>
                  router.push(
                    `/articles/${encodeURIComponent(focusedArticle.slug)}`
                  )
                }
                className="rounded-md bg-[var(--color-primary)] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[var(--color-primary-dark)] transition-colors"
              >
                阅读文章
              </button>
              <button
                type="button"
                onClick={clearFocus}
                className="rounded-md border border-[color:var(--color-line)] px-3 py-1.5 text-xs text-[color:var(--color-ink-soft)]/75 hover:border-[var(--color-primary)]/50 hover:text-[var(--color-primary)] transition-colors"
              >
                取消聚焦
              </button>
            </div>
          </div>
        )}
      </div>

      <p className="mt-3 text-xs text-[color:var(--color-ink-soft)]/60">
        拖动旋转 · 滚轮缩放 · 悬停高亮关联文章 · 点击星星聚焦 · 再次点击或点空白取消
      </p>

      {/* 无障碍与降级入口 */}
      <ul className="sr-only">
        {visibleArticles.map((article) => (
          <li key={article.slug}>
            <a href={`/articles/${encodeURIComponent(article.slug)}`}>
              {article.title}
            </a>
          </li>
        ))}
      </ul>
    </div>
  );
}
