/**
 * 灯箱：全屏查看图片，支持左右切换、Esc 关闭
 */
"use client";

import { useEffect } from "react";
import { ChevronLeft, ChevronRight, X } from "lucide-react";

export interface LightboxPhoto {
  url: string;
  caption?: string;
}

export function Lightbox({
  photos,
  index,
  onClose,
  onIndex,
}: {
  photos: LightboxPhoto[];
  index: number;
  onClose: () => void;
  onIndex: (i: number) => void;
}) {
  const photo = photos[index];
  const step = (d: number) => onIndex((index + d + photos.length) % photos.length);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      else if (e.key === "ArrowLeft") step(-1);
      else if (e.key === "ArrowRight") step(1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  if (!photo) return null;
  const btn =
    "absolute rounded-full bg-[var(--color-accent)] p-3 text-[var(--color-onyx)]";
  return (
    <div
      className="fixed inset-0 z-[100] flex flex-col items-center justify-center bg-[#0d0d12]/95 p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={photo.url}
        alt={photo.caption ?? ""}
        className="max-h-[80vh] max-w-full object-contain"
        onClick={(e) => e.stopPropagation()}
      />
      {photo.caption && (
        <p className="mt-4 font-display text-2xl font-black text-[#f3efe5]">{photo.caption}</p>
      )}
      <button className={`${btn} right-5 top-5`} onClick={onClose} aria-label="关闭">
        <X className="h-6 w-6" />
      </button>
      {photos.length > 1 && (
        <>
          <button
            className={`${btn} left-5 top-1/2 -translate-y-1/2`}
            aria-label="上一张"
            onClick={(e) => {
              e.stopPropagation();
              step(-1);
            }}
          >
            <ChevronLeft className="h-6 w-6" />
          </button>
          <button
            className={`${btn} right-5 top-1/2 -translate-y-1/2`}
            aria-label="下一张"
            onClick={(e) => {
              e.stopPropagation();
              step(1);
            }}
          >
            <ChevronRight className="h-6 w-6" />
          </button>
        </>
      )}
    </div>
  );
}
