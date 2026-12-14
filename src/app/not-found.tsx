/**
 * 全局 404 页面
 * Next.js App Router 约定：app/not-found.tsx
 *
 * 包含 onClick 事件处理器，需要是 Client Component
 */
"use client";

import Link from "next/link";
import { ArrowLeft, ArrowUpRight } from "lucide-react";

export default function NotFound() {
  return (
    <div className="py-6 lg:py-10">
      <div className="relative overflow-hidden bg-[var(--color-accent)] px-6 py-10 lg:px-14 lg:py-16">
        {/* 缺了一块的月亮 */}
        <span
          aria-hidden="true"
          className="absolute -right-10 -top-10 h-44 w-44 rounded-full bg-[var(--color-primary)] lg:h-72 lg:w-72"
        />
        <p className="relative text-sm font-black tracking-[0.3em] text-[var(--color-onyx)]">
          LOST IN SPACE
        </p>
        <h1 className="relative mt-2 font-display text-[7.5rem] font-black leading-none text-[var(--color-onyx)] sm:text-[11rem] lg:text-[16rem]">
          404
        </h1>
        <p className="relative mt-4 font-serif text-3xl font-black text-[var(--color-onyx)] lg:text-5xl">
          这一页，被月亮吃掉了。
        </p>
        <p className="relative mt-3 max-w-md text-[var(--color-onyx)]/70">
          你访问的页面不存在或已被移除，换个入口继续逛逛吧。
        </p>
        <div className="relative mt-8 flex flex-wrap gap-3">
          <Link
            href="/"
            className="inline-flex items-center gap-2 rounded-full bg-[var(--color-onyx)] px-6 py-3 font-black text-[#f3efe5] transition-transform hover:-translate-y-0.5"
          >
            返回首页
            <ArrowUpRight className="h-5 w-5" />
          </Link>
          <Link
            href="/about"
            className="inline-flex items-center gap-2 rounded-full border-4 border-[var(--color-onyx)] px-6 py-3 font-black text-[var(--color-onyx)] transition-transform hover:-translate-y-0.5"
          >
            去看关于我
          </Link>
          <button
            type="button"
            onClick={() => window.history.back()}
            className="inline-flex items-center gap-2 px-4 py-3 font-black text-[var(--color-onyx)] underline decoration-4 underline-offset-4"
          >
            <ArrowLeft className="h-5 w-5" />
            返回上一页
          </button>
        </div>
      </div>
    </div>
  );
}
