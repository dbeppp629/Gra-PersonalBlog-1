import Link from "next/link";
import styles from "./pagination.module.css";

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
  function turn(direction: -1 | 1) {
    const target = currentPage + direction;
    const label = direction === -1 ? "上一页" : "下一页";
    return target < 1 || target > totalPages ? (
      <span className={styles.turn} aria-disabled="true">{label}</span>
    ) : (
      <Link className={styles.turn} rel={direction === -1 ? "prev" : "next"} href={getHref(target)}>
        {label}
      </Link>
    );
  }

  return (
    <nav className={styles.folio} aria-label="文章分页">
      {turn(-1)}
      <div className={styles.numbers}>
        {pages.map((page, index) => page === "..." ? (
          <span key={"gap-" + index} aria-hidden="true">…</span>
        ) : (
          <Link key={page} href={getHref(page)} aria-label={"第 " + page + " 页"}
            aria-current={page === currentPage ? "page" : undefined}>
            {String(page).padStart(2, "0")}
          </Link>
        ))}
      </div>
      {turn(1)}
    </nav>
  );
}
