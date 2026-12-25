"use client";

import { useEffect, useRef } from "react";
import { usePathname } from "next/navigation";

export function MotionLayer() {
  const pathname = usePathname();
  const barRef = useRef<HTMLDivElement>(null);
  const ringRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const bar = barRef.current;
    let frame = 0;
    const paint = () => {
      frame = 0;
      const max = document.documentElement.scrollHeight - window.innerHeight;
      const y = Math.max(0, window.scrollY);
      const ratio = max > 0 ? Math.min(1, y / max) : 0;
      if (bar) bar.style.transform = `scaleX(${ratio})`;
    };
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(paint);
    };
    const observer = new ResizeObserver(schedule);
    observer.observe(document.body);
    schedule();
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", schedule);
    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
    };
  }, []);

  // 只对首屏外的文章卡片做一次入场，内容始终可见。
  useEffect(() => {
    const media = matchMedia("(prefers-reduced-motion: reduce)");
    const io = new IntersectionObserver(entries => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        io.unobserve(entry.target);
        if (!media.matches && entry.boundingClientRect.top > innerHeight * .85) {
          entry.target.animate([{ opacity: .65, translate: "0 8px" }, { opacity: 1, translate: "0 0" }],
            { duration: 260, easing: "ease-out" });
        }
      }
    });
    document.querySelectorAll("main .mag-tile, main .mag-feature").forEach(el => io.observe(el));
    return () => io.disconnect();
  }, [pathname]);

  useEffect(() => {
    const ring = ringRef.current;
    if (!ring || !window.matchMedia("(hover: hover) and (pointer: fine)").matches) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let frame = 0;
    let latest: MouseEvent | undefined;
    let card: HTMLElement | null = null;
    let moon: HTMLElement | null = null;
    function resetCard() {
      card?.style.removeProperty("--drift-x");
      card?.style.removeProperty("--drift-y");
      card = null;
    }
    function resetMoon() {
      moon?.style.removeProperty("--gaze");
      moon = null;
    }
    const onLeave = () => {
      cancelAnimationFrame(frame);
      frame = 0;
      latest = undefined;
      ring.dataset.on = "";
      resetCard();
      resetMoon();
    };
    const onMove = (event: MouseEvent) => {
      latest = event;
      if (frame) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        const e = latest;
        latest = undefined;
        if (!e) return;
        const el = e.target;
        if (!(el instanceof Element)) return;
        const { clientX: x, clientY: y } = e;
        const next = el.closest<HTMLElement>(".mag-link");
        const face = document.querySelector<HTMLElement>(".floating-assistant:not([hidden]) .home-profile-art, .home-profile-trigger:not([data-docked]) .home-profile-art");
        const rect = next?.getBoundingClientRect();
        const box = face?.getBoundingClientRect();
        if (card !== next) resetCard();
        card = next;
        if (card && rect?.width && rect.height) {
          card.style.setProperty("--drift-x", ((x - rect.left) / rect.width - .5) * 12 + "px");
          card.style.setProperty("--drift-y", ((y - rect.top) / rect.height - .5) * 10 + "px");
        }
        if (moon !== face) resetMoon();
        moon = face;
        if (face && box) {
          const dx = x - box.left - box.width / 2;
          const dy = y - box.top - box.height / 2;
          const gain = 3 / Math.max(80, Math.hypot(dx, dy));
          face.style.setProperty("--gaze", dx * gain + "px " + dy * gain + "px");
        }
        const hot = el.closest("a[href],button:enabled,[role=button],summary,label");
        const mode = el.closest("input,textarea,select,[contenteditable=true],.article-content p") ? "text"
          : el.closest(".mag-feature-media,.mag-wide-media,.mag-tile-media") ? "cover"
          : el.closest(".share-photo") ? "zoom"
          : el.closest("button[aria-label^='播放']") ? "play"
          : hot ? "action" : "idle";
        ring.style.translate = x + "px " + y + "px";
        const visible = mode === "text" ? "" : "1";
        if (ring.dataset.on !== visible) ring.dataset.on = visible;
        if (ring.dataset.mode !== mode) ring.dataset.mode = mode;
      });
    };
    window.addEventListener("mousemove", onMove, { passive: true });
    window.addEventListener("scroll", onLeave, { passive: true });
    window.addEventListener("blur", onLeave);
    document.documentElement.addEventListener("mouseleave", onLeave);
    return () => {
      onLeave();
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("scroll", onLeave);
      window.removeEventListener("blur", onLeave);
      document.documentElement.removeEventListener("mouseleave", onLeave);
    };
  }, []);

  return (
    <>
      <div ref={barRef} className="fx-progress" aria-hidden="true" />
      <div ref={ringRef} className="fx-ring" aria-hidden="true" />
    </>
  );
}
