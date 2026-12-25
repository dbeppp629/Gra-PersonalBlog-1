"use client";

import { type RefObject, useLayoutEffect, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, X, ZoomIn, ZoomOut } from "lucide-react";
import "./lightbox.css";

export interface LightboxPhoto {
  url: string;
  caption?: string;
}

export function Lightbox({
  origin,
  photos,
  index,
  onClose,
  onIndex,
}: {
  origin?: RefObject<HTMLButtonElement | null>;
  photos: LightboxPhoto[];
  index: number;
  onClose: () => void;
  onIndex: (i: number) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const picture = useRef<HTMLImageElement>(null);
  const start = useRef<[number, number] | null>(null);
  const [zoomWidth, setZoomWidth] = useState(0);
  const photo = photos[index];
  const multiple = photos.length > 1;

  const firstPhoto = useRef(index);
  const closing = useRef(false);
  const drag = useRef<number | null>(null);

  function fly(out: boolean) {
    const target = origin?.current;
    const image = picture.current;
    if (!target || !image || zoomWidth || index !== firstPhoto.current ||
        matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const a = target.getBoundingClientRect();
    if (!a.width || a.bottom < 0 || a.top > innerHeight) return;
    image.getAnimations().forEach(animation => animation.cancel());
    const b = image.getBoundingClientRect();
    if (!b.width || !b.height) return;
    const x = a.left + a.width / 2 - b.left - b.width / 2;
    const y = a.top + a.height / 2 - b.top - b.height / 2;
    const scale = Math.max(a.width / b.width, a.height / b.height);
    const cropX = Math.max(0, 50 * (1 - a.width / (b.width * scale)));
    const cropY = Math.max(0, 50 * (1 - a.height / (b.height * scale)));
    const frames = [
      { transform: `translate(${x}px,${y}px) scale(${scale})`, clipPath: `inset(${cropY}% ${cropX}%)` },
      { transform: "none", clipPath: "inset(0%)" },
    ];
    return image.animate(out ? frames.reverse() : frames, {
      duration: out ? 270 : 420, easing: "cubic-bezier(.22,.78,.21,1)", fill: out ? "forwards" : "none",
    });
  }

  function dismiss() {
    if (closing.current) return;
    closing.current = true;
    const exit = fly(true);
    if (!exit) return onClose();
    dialog.current?.setAttribute("data-closing", "");
    void exit.finished.then(onClose, onClose);
  }

  function step(d: number) {
    if (!multiple || closing.current) return;
    setZoomWidth(0);
    stage.current?.style.setProperty("--slide",d>0?"6%":"-6%");
    onIndex((index + d + photos.length) % photos.length);
  }

  useLayoutEffect(() => {
    const el = dialog.current;
    if (!el) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    el.showModal();
    return () => {
      el.close();
      document.body.style.overflow = previous;
    };
  }, []);

  useLayoutEffect(() => {
    const el = stage.current;
    if (!el || !zoomWidth) return;
    el.scrollLeft = (el.scrollWidth - el.clientWidth) / 2;
    el.scrollTop = (el.scrollHeight - el.clientHeight) / 2;
  }, [zoomWidth]);

  if (!photo) return null;
  return (
    <dialog
      ref={dialog}
      aria-label="图片预览"
      className="photo-viewer"
      onCancel={event => { event.preventDefault(); dismiss(); }}
      onClick={event => { if (event.target === event.currentTarget) dismiss(); }}
      onKeyDown={event => {
        if (zoomWidth || event.altKey || event.metaKey || event.ctrlKey) return;
        if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
          event.preventDefault();
          step(event.key === "ArrowLeft" ? -1 : 1);
        }
      }}
    >
      <button className="photo-close" onClick={dismiss} aria-label="关闭"><X size={22} /></button>
      <div
        ref={stage}
        className="photo-stage"
        tabIndex={zoomWidth ? 0 : -1}
        onClick={event => { if (event.target === event.currentTarget) dismiss(); }}
        onTouchStart={e => {
          const t = e.touches[0];
          start.current = !zoomWidth && e.touches.length === 1 ? [t.clientX, t.clientY] : null;
        }}
        onTouchCancel={() => { start.current = null; }}
        onTouchEnd={e => {
          if (!start.current) return;
          const dx = e.changedTouches[0].clientX - start.current[0];
          const dy = e.changedTouches[0].clientY - start.current[1];
          if (Math.abs(dx) > Math.max(45, Math.abs(dy) * 1.5)) step(dx < 0 ? 1 : -1);
          start.current = null;
        }}
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img key={index} ref={picture} draggable={false}
          onLoad={() => { if (!closing.current) fly(false); }}
          onPointerDown={event => {
            if (!origin || !multiple || zoomWidth || event.pointerType !== "mouse" || event.button !== 0) return;
            drag.current = event.clientX;
            event.currentTarget.setPointerCapture(event.pointerId);
          }}
          onPointerMove={event => {
            if (drag.current !== null && !matchMedia("(prefers-reduced-motion: reduce)").matches)
              event.currentTarget.style.translate = (event.clientX - drag.current) * .4 + "px";
          }}
          onLostPointerCapture={event => {
            drag.current = null;
            event.currentTarget.style.translate = "";
          }}
          onPointerUp={event => {
            if (drag.current === null) return;
            const delta = event.clientX - drag.current;
            drag.current = null;
            event.currentTarget.style.translate = "";
            if (Math.abs(delta) > 48) step(delta < 0 ? 1 : -1);
          }} src={photo.url} alt={photo.caption ?? ""}
          style={zoomWidth ? { width: zoomWidth, maxWidth: "none", maxHeight: "none" } : undefined} />
      </div>
      <p aria-live="polite">{multiple && <strong className="mr-4 tabular-nums">{index+1} / {photos.length}</strong>}{photo.caption}</p>
      <div className="photo-tools">
        {multiple && <button aria-label="上一张" onClick={() => step(-1)}><ArrowLeft size={22} /></button>}
        <button aria-label={zoomWidth ? "还原图片" : "放大细节"}
          onClick={() => setZoomWidth(zoomWidth ? 0 : (picture.current?.clientWidth ?? 0) * 2)}>
          {zoomWidth ? <ZoomOut size={22} /> : <ZoomIn size={22} />}
        </button>
        {multiple && <button aria-label="下一张" onClick={() => step(1)}><ArrowRight size={22} /></button>}
      </div>
    </dialog>
  );
}
