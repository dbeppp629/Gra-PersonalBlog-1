"use client";

import { useEffect, useRef } from "react";
import { usePathname } from "next/navigation";

const REVEAL_SELECTOR = [
  ".mag-feature",
  ".mag-tile",
  ".mag-heading",
  ".home-profile",
  "main article > *",
  "main section",
].join(",");

/** 全站动效层：换页幕布、滚动进度条、滚动入场、跟随光标圈 */
export function MotionLayer() {
  const pathname = usePathname();
  const barRef = useRef<HTMLDivElement>(null);
  const ringRef = useRef<HTMLDivElement>(null);
  const topRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const bar = barRef.current;
    const top = topRef.current;
    const onScroll = () => {
     const max = document.documentElement.scrollHeight - window.innerHeight;
     const ratio = max > 0 ? Math.min(1, window.scrollY / max) : 0;
     if (bar) bar.style.transform = `scaleX(${ratio})`;
     if (top) {
       top.style.setProperty("--p", `${Math.round(ratio * 360)}deg`);
       top.dataset.show = window.scrollY > 600 ? "1" : "";
     }
   };
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => {
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
    };
  }, [pathname]);

  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const timer = window.setTimeout(() => {
      const targets = Array.from(document.querySelectorAll<HTMLElement>(REVEAL_SELECTOR)).filter(
        (el) => !el.parentElement?.closest(".reveal") && el.getBoundingClientRect().top > window.innerHeight * 0.6,
      );
      const io = new IntersectionObserver(
        (entries) => {
          for (const e of entries) {
            if (!e.isIntersecting) continue;
            e.target.classList.add("reveal-in");
            io.unobserve(e.target);
          }
        },
        { rootMargin: "0px 0px -8% 0px", threshold: 0.05 },
      );
      targets.forEach((el, i) => {
        el.classList.add("reveal");
        el.style.setProperty("--reveal-delay", `${(i % 3) * 90}ms`);
        io.observe(el);
      });
      cleanup = () => io.disconnect();
    }, 150);
    let cleanup = () => {};
    return () => {
      window.clearTimeout(timer);
      cleanup();
    };
  }, [pathname]);

  useEffect(() => {
    const ring = ringRef.current;
    if (!ring || !window.matchMedia("(hover: hover) and (pointer: fine)").matches) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let x = -100;
    let y = -100;
    let cx = x;
    let cy = y;
    let raf = 0;
    const tick = () => {
      cx += (x - cx) * 0.18;
      cy += (y - cy) * 0.18;
      ring.style.transform = `translate3d(${cx}px, ${cy}px, 0) translate(-50%, -50%)`;
      raf = requestAnimationFrame(tick);
    };
    const onMove = (e: MouseEvent) => {
      x = e.clientX;
      y = e.clientY;
      ring.dataset.on = "1";
      const hot = (e.target as Element | null)?.closest("a,button,[role=button],summary,label");
      ring.dataset.hot = hot ? "1" : "";
    };
    const onLeave = () => {
      ring.dataset.on = "";
    };
    raf = requestAnimationFrame(tick);
    window.addEventListener("mousemove", onMove, { passive: true });
    document.documentElement.addEventListener("mouseleave", onLeave);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("mousemove", onMove);
      document.documentElement.removeEventListener("mouseleave", onLeave);
    };
  }, []);

  return (
    <>
      <div ref={barRef} className="fx-progress" aria-hidden="true" />
      <div key={pathname} className="fx-curtain" aria-hidden="true" />
      <div ref={ringRef} className="fx-ring" aria-hidden="true" />
      <button
        ref={topRef}
        type="button"
        className="fx-top"
        aria-label="回到顶部"
        onClick={() => window.scrollTo({ top: 0, behavior: "smooth" })}
      >
        <span aria-hidden="true">↑</span>
      </button>
    </>
  );
}
