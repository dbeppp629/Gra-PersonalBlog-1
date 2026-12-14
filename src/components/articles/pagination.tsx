/**
 * 分页组件 —— 杂志风
 *
 * 页码用衬线字 + 番茄红圆点
 * 当前页用柠檬黄高亮，而非方块
 */
"use client";

import Link from "next/link";
import { cn } from "@/lib/utils";

interface PaginationProps {
  currentPage: number;
  totalPages: number;
  basePath?: string;
  query?: Record<string, string | undefined>;
}

export function Pagination({
  currentPage,
  totalPages,
  basePath = "/",
  query = {},
}: PaginationProps) {
  if (totalPages <= 1) return null;

  const getHref = (page: number): string => {
    const params = new URLSearchParams();
    if (page > 1) params.set("page", String(page));
    for (const [key, value] of Object.entries(query)) {
      if (value) params.set(key, value);
    }
    const search = params.toString();
    return search ? `${basePath}?${search}` : basePath;
  };

  const getPageNumbers = (): (number | "...")[] => {
    if (totalPages <= 7) return Array.from({ length: totalPages }, (_, i) => i + 1);
    const pages: (number | "...")[] = [1];
    if (currentPage > 3) pages.push("...");
    const start = Math.max(2, currentPage - 1);
    const end = Math.min(totalPages - 1, currentPage + 1);
    for (let i = start; i <= end; i++) pages.push(i);
    if (currentPage < totalPages - 2) pages.push("...");
    pages.push(totalPages);
    return pages;
  };

  const pages = getPageNumbers();
  const hasPrev = currentPage > 1;
  const hasNext = currentPage < totalPages;

  return (
    <nav className="mt-10 pt-6 border-t border-[color:var(--color-line)]" aria-label="分页">
      <div className="flex items-center justify-center gap-6">
        {/* 上一页 */}
        {hasPrev ? (
          <Link
            href={getHref(currentPage - 1)}
            className="font-serif text-sm hover:text-[var(--color-primary)] transition-colors flex items-center gap-2"
          >
            <span className="w-2 h-2 bg-[var(--color-primary)] rotate-45" />
            上一页
          </Link>
        ) : (
          <span className="font-serif text-sm text-[color:var(--color-line)] flex items-center gap-2 cursor-not-allowed">
            <span className="w-2 h-2 bg-[color:var(--color-line)] rotate-45" />
            上一页
          </span>
        )}

        {/* 页码圆点 */}
        <div className="flex items-center gap-3">
          {pages.map((page, index) =>
            page === "..." ? (
              <span key={`dots-${index}`} className="text-[color:var(--color-line)] font-serif">
                ···
              </span>
            ) : (
              <Link
                key={page}
                href={getHref(page)}
                aria-current={page === currentPage ? "page" : undefined}
                className={cn(
                  "flex items-center justify-center",
                  page === currentPage
                    ? "w-8 h-8 rounded-full bg-[var(--color-accent)] text-[var(--color-onyx)] font-serif font-bold text-sm"
                    : "w-3 h-3 rounded-full bg-[color:var(--color-line)] hover:bg-[var(--color-primary)] transition-colors",
                  page !== currentPage && "text-transparent" // 非当前页只显示圆点，不显示数字
                )}
              >
                {page}
              </Link>
            )
          )}
        </div>

        {/* 下一页 */}
        {hasNext ? (
          <Link
            href={getHref(currentPage + 1)}
            className="font-serif text-sm hover:text-[var(--color-primary)] transition-colors flex items-center gap-2"
          >
            下一页
            <span className="w-2 h-2 bg-[var(--color-primary)] rotate-45" />
          </Link>
        ) : (
          <span className="font-serif text-sm text-[color:var(--color-line)] flex items-center gap-2 cursor-not-allowed">
            下一页
            <span className="w-2 h-2 bg-[color:var(--color-line)] rotate-45" />
          </span>
        )}
      </div>
    </nav>
  );
}
