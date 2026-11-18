/**
 * 文章卡片组件 —— 杂志编辑风
 *
 * 无卡片背景，改为：
 * - 标题 marker 高亮（柠檬黄色块）
 * - 顶部小标签（番茄红方块装饰）
 * - 排版驱动，用细线分隔
 */
import Link from "next/link";
import { Calendar, Clock } from "lucide-react";
import type { Article } from "@/lib/types";
import { formatDate } from "@/lib/utils";

export function ArticleCard({ article }: { article: Article }) {
  return (
    // data-article-* 供侧边栏时间轴扫描 DOM 构建同步条目
    <article
      id={`article-${article.slug}`}
      data-article-slug={article.slug}
      data-article-title={article.title}
      data-article-date={formatDate(article.publishedAt)}
      className="group py-8 first:pt-0 last:pb-0 border-b border-[color:var(--color-line)] last:border-b-0"
    >
      <Link href={`/articles/${article.slug}`} className="block">
        {/* 标题：marker 高亮 */}
        <h2 className="font-serif font-black text-2xl md:text-3xl leading-tight mb-3">
          <span className="marker-title">
            {article.title}
          </span>
        </h2>

        {/* 元信息行：日期 + 阅读时间 + 标签（统一墨色，不标红） */}
        <div className="flex items-center gap-4 text-[11px] uppercase tracking-[0.2em] text-[color:var(--color-ink-soft)]/60 mb-4">
          <span className="flex items-center gap-1">
            <Calendar className="w-3 h-3" />
            {formatDate(article.publishedAt)}
          </span>
          <span className="flex items-center gap-1">
            <Clock className="w-3 h-3" />
            {article.readingTime} 分钟
          </span>
          {/* 标签小方点 */}
          {article.tags.slice(0, 2).map((tag) => (
            <span key={tag} className="hidden sm:inline-block px-2 py-0.5 border border-[color:var(--color-line)] text-[10px]">
              {tag}
            </span>
          ))}
        </div>

        {/* 摘要：衬线字体斜体 */}
        <p className="font-serif italic text-[15px] md:text-base text-[color:var(--color-ink-soft)] leading-relaxed max-w-[640px]">
          {article.excerpt}
        </p>
      </Link>
    </article>
  );
}
