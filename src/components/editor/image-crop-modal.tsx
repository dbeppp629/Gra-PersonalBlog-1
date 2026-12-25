/**
 * 图片裁剪弹窗
 * 在编辑器中对已插入的图片进行裁剪：
 * - 可拖拽移动选区、右下角手柄调整大小
 * - 支持自由 / 16:9 / 4:3 / 1:1 比例
 * - 用 Canvas 输出裁剪后的图片（DataURL）
 */
"use client";

import { useRef, useState, useEffect } from "react";
import { X, Check } from "lucide-react";

/** 裁剪框（显示坐标系，单位 px） */
interface CropBox {
  x: number;
  y: number;
  w: number;
  h: number;
}

interface ImageCropModalProps {
  /** 被裁剪图片的 src */
  src: string;
  /** 应用裁剪，参数为裁剪后图片的 DataURL */
  onApply: (dataUrl: string) => void;
  onClose: () => void;
}

const MIN_SIZE = 30;

export function ImageCropModal({ src, onApply, onClose }: ImageCropModalProps) {
  const imgRef = useRef<HTMLImageElement>(null);
  /** 裁剪框状态（相对图片显示尺寸的坐标） */
  const [box, setBox] = useState<CropBox>({ x: 40, y: 30, w: 260, h: 146 });
  /** 图片是否加载完成（加载后才能拿到显示尺寸） */
  const [error, setError] = useState("");
  const [loaded, setLoaded] = useState(false);
  /** 拖拽状态：move 移动选区 / resize 调整大小 */
  const dragRef = useRef<{
    mode: "move" | "resize";
    startX: number;
    startY: number;
    startBox: CropBox;
  } | null>(null);

  /** 把裁剪框限制在图片显示范围内 */
  const clampBox = (b: CropBox): CropBox => {
    const img = imgRef.current;
    if (!img) return b;
    const W = img.clientWidth;
    const H = img.clientHeight;
    const w = Math.max(MIN_SIZE, Math.min(b.w, W));
    const h = Math.max(MIN_SIZE, Math.min(b.h, H));
    return {
      w,
      h,
      x: Math.max(0, Math.min(b.x, W - w)),
      y: Math.max(0, Math.min(b.y, H - h)),
    };
  };

  // 全局鼠标事件：拖拽移动 / 缩放
  useEffect(() => {
    const onMove = (e: MouseEvent) => {
      const d = dragRef.current;
      if (!d) return;
      const dx = e.clientX - d.startX;
      const dy = e.clientY - d.startY;
      if (d.mode === "move") {
        setBox(clampBox({ ...d.startBox, x: d.startBox.x + dx, y: d.startBox.y + dy }));
      } else {
        setBox(clampBox({ ...d.startBox, w: d.startBox.w + dx, h: d.startBox.h + dy }));
      }
    };
    const onUp = () => (dragRef.current = null);
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
    return () => {
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
    };
  }, []);

  /** 设置固定比例（传入 undefined 表示自由比例） */
  const applyAspect = (ratio?: number) => {
    if (!ratio) return;
    setBox((b) => clampBox({ ...b, h: b.w / ratio }));
  };

  /** 执行裁剪：把选区绘制到 Canvas，导出 DataURL */
  const apply = () => {
    const img = imgRef.current;
    if (!img) return;
    // 显示尺寸 → 原始尺寸的换算比例
    const scale = img.naturalWidth / img.clientWidth;
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(box.w * scale);
    canvas.height = Math.round(box.h * scale);
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    try {
      ctx.drawImage(
        img,
        box.x * scale,
        box.y * scale,
        box.w * scale,
        box.h * scale,
        0,
        0,
        canvas.width,
        canvas.height
      );
      onApply(canvas.toDataURL("image/png"));
    } catch {
      // 跨域图片会污染 Canvas 导致导出失败
      setError("暂时无法裁剪。外部图片请先下载并上传到素材库。");
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[var(--color-onyx)]/60 p-4">
      <div className="ui-panel w-full max-w-2xl bg-[var(--color-paper)] border-4 border-[var(--color-ink)] shadow-2xl">
        {/* 头部 */}
        <div className="flex items-center justify-between px-4 py-3 border-b border-[color:var(--color-line)]">
          <h4 className="font-semibold text-sm">裁剪图片</h4>
          <button onClick={onClose} className="p-1 rounded hover:bg-[color:var(--color-line)]/40">
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* 裁剪区域：图片 + 选框 */}
        <div className="p-4 flex justify-center bg-[color:var(--color-line)]/15">
          <div className="relative inline-block select-none">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              ref={imgRef}
              src={src}
              alt="待裁剪图片"
              onLoad={() => setLoaded(true)}
              className="max-w-full max-h-[50vh] block"
              draggable={false}
            />
            {loaded && (
              <>
                {/* 遮罩：选区外变暗 */}
                <div
                  className="absolute inset-0 pointer-events-none"
                  style={{
                    background:
                      "linear-gradient(rgba(0,0,0,.45), rgba(0,0,0,.45))",
                    // 用 clip-path 挖出选区
                    clipPath: `polygon(0 0, 100% 0, 100% 100%, 0 100%, 0 0, ${box.x}px ${box.y}px, ${box.x}px ${box.y + box.h}px, ${box.x + box.w}px ${box.y + box.h}px, ${box.x + box.w}px ${box.y}px, ${box.x}px ${box.y}px)`,
                  }}
                />
                {/* 选框本体 */}
                <div
                  className="absolute border-2 border-[var(--color-accent)] cursor-move"
                  style={{ left: box.x, top: box.y, width: box.w, height: box.h }}
                  onMouseDown={(e) => {
                    e.preventDefault();
                    dragRef.current = { mode: "move", startX: e.clientX, startY: e.clientY, startBox: box };
                  }}
                >
                  {/* 右下角缩放手柄 */}
                  <div
                    className="absolute -right-2 -bottom-2 w-4 h-4 bg-[var(--color-accent)] rounded-sm cursor-nwse-resize"
                    onMouseDown={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      dragRef.current = { mode: "resize", startX: e.clientX, startY: e.clientY, startBox: box };
                    }}
                  />
                </div>
              </>
            )}
          </div>
        </div>

        {error && <p role="alert" className="px-4 py-2 font-bold text-danger">{error}</p>}
        {/* 底部操作：比例 + 确认 */}
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 border-t border-[color:var(--color-line)]">
          <div className="flex items-center gap-2 text-xs">
            <span className="text-[color:var(--color-ink-soft)]/60">比例：</span>
            {[
              { label: "自由", value: undefined },
              { label: "16:9", value: 16 / 9 },
              { label: "4:3", value: 4 / 3 },
              { label: "1:1", value: 1 },
            ].map((r) => (
              <button
                key={r.label}
                onClick={() => applyAspect(r.value)}
                className="px-2 py-1 rounded border border-[color:var(--color-line)] hover:border-[var(--color-primary)] hover:text-[var(--color-primary)] transition-colors"
              >
                {r.label}
              </button>
            ))}
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={onClose}
              className="px-3 py-1.5 rounded-full text-sm font-bold bg-[color:var(--color-line)]/25 hover:bg-[var(--color-accent)] hover:text-[var(--color-onyx)] transition-colors"
            >
              取消
            </button>
            <button
              onClick={apply}
              className="flex items-center gap-1 px-5 py-2 rounded-full bg-[var(--color-accent)] text-[var(--color-onyx)] text-sm font-black transition-colors"
            >
              <Check className="w-4 h-4" />
              应用裁剪
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
