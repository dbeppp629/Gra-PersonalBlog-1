"use client";

import { useLayoutEffect, useRef, type RefObject, type ReactNode } from "react";

const reduced = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
const easing = "cubic-bezier(.22,.78,.21,1)";

// 让目标图标从原图标的中心和尺寸过渡到它在页面中的实际位置。
export function flyIcon(target: HTMLElement, from: DOMRect, to = target.getBoundingClientRect()) {
  if (reduced() || !from.width || !to.width) return;
  const x = from.left + from.width / 2 - to.left - to.width / 2;
  const y = from.top + from.height / 2 - to.top - to.height / 2;
  return target.animate([
    { transform: `translate(${x}px,${y}px) scale(${from.width / to.width})` },
    { transform: "none" },
  ], { duration: 450, easing });
}

export function ChangingCount({ value, format = false }: { value: number; format?: boolean }) {
  const label = useRef<HTMLSpanElement>(null);
  const previous = useRef(value);
  useLayoutEffect(() => {
    const direction = Math.sign(value - previous.current);
    previous.current = value;
    if (!direction || reduced()) return;
    const animation = label.current?.animate([
      { translate: `0 ${direction * .6}em`, opacity: .1 },
      { translate: "0 0", opacity: 1 },
    ], { duration: 240, easing });
    return () => animation?.cancel();
  }, [value]);
  return <bdi className="motion-count" ref={label}>{format ? value.toLocaleString() : value}</bdi>;
}

type Row = { top: number; left: number; node: HTMLElement; animation?: Animation };

// Measure the layout positions, independent of any hover or in-flight translation.
export function MotionRows({ as: Tag = "div", children, className, revision }: {
  as?: "div" | "ul" | "ol"; children: ReactNode; className?: string; revision?: string;
}) {
  const host = useRef<HTMLElement | null>(null);
  useRowMotion(host, revision ?? children, true);
  return <Tag className={className} ref={(el: HTMLElement | null) => { host.current = el; }}>{children}</Tag>;
}

export function useRowMotion(host: RefObject<HTMLElement | null>, revision: ReactNode, shrink = false) {
  const rows = useRef(new Map<string, Row>());
  const size = useRef({ width: 0, height: 0 });
  const collapse = useRef<Animation | undefined>(undefined);
  const mounted = useRef(false);
  useLayoutEffect(() => {
    const list = host.current;
    if (!list) return;
    if (reduced()) {
      mounted.current = false;
      rows.current.clear();
      return;
    }
    const next = new Map<string, Row>();
    for (const node of list.children) {
      if (!(node instanceof HTMLElement)) continue;
      const id = node.dataset.motionId ?? node.id;
      if (!id) continue;
      next.set(id, { node, top: node.offsetTop, left: node.offsetLeft });
    }
    const animate = mounted.current && size.current.width === list.offsetWidth;
    if (shrink && (rows.current.size !== next.size || typeof revision === "string")) {
      collapse.current?.cancel();
      const height = list.offsetHeight;
      const before = size.current.height;
      if (animate && height < before && before - height < innerHeight) {
        size.current.height = height;
        collapse.current = list.animate([
          { height: before + "px", overflow: "clip" },
          { height: height + "px", overflow: "clip" },
        ], { duration: 290, easing });
      }
    }
    if (collapse.current?.playState !== "running") size.current = { width:list.offsetWidth, height:list.offsetHeight };
    for (const [key, row] of next) {
      const old = rows.current.get(key);
      if (old?.node === row.node && old.top === row.top && old.left === row.left) {
        row.animation = old.animation;
        continue;
      }
      old?.animation?.cancel();
      if (!animate) continue;
      const dx = old ? old.left - row.left : 0;
      const dy = old ? old.top - row.top : 12;
      const near = Math.abs(dy) < 420 && Math.abs(dx) < innerWidth;
      row.animation = row.node.animate([
        { translate: near ? `${dx}px ${dy}px` : "0 10px", opacity: old && near ? 1 : 0 },
        { translate: "0 0", opacity: 1 },
      ], { duration: 290, easing });
    }
    mounted.current = true;
    rows.current = next;
  }, [host, revision, shrink]);
}
