"use client";

import { Pin } from "lucide-react";
import type { CSSProperties } from "react";
import { useTranslatedText } from "@/lib/i18n";

type Variant = "feature" | "wide" | "tile";

export function CardTitle({ variant, title, pinned }: { variant: Variant; title: string; pinned?: boolean }) {
  const text = useTranslatedText(title);
  // 按显示语言估算全角宽度，字号相对文字栏计算，给标点和单词换行留出空间。
  let width = 0;
  for (const char of text) {
    width += /\s/.test(char) ? .3 : /[\u0021-\u024f]/.test(char) ? .56 : 1;
  }
  const max = { feature: 19, wide: 14, tile: 12 }[variant];
  const columns = Math.max(1, Math.min(10, Math.ceil(width / 2)), Math.ceil(width / 3));
  const size = Math.min(max, 98 / (columns + (pinned ? 1.4 : 0)));
  // 两段长度接近时，优先在中文标点后断行。
  const halves = text.split(/(?<=[，：；、。！？])/u);
  const paired = halves.length === 2 && width >= 11 && width <= 20 &&
    Math.abs(halves[0].length - halves[1].length) <= 1;
  return (
    <h2 className={`mag-${variant}-title`} translate="no" title={width > 26 ? text : undefined}
      style={{ "--headline-size": `${size}cqi` } as CSSProperties}>
      {pinned && <small className="mag-pin"><Pin size={12} aria-hidden="true" />置顶</small>}
      <span>{paired ? <>{halves[0]}<br />{halves[1]}</> : text}</span>
    </h2>
  );
}
