/**
 * 确认对话框（Client Component）
 *
 * 替代 window.confirm：原生对话框在部分浏览器/环境下会被自动处理或闪退，
 * 这里用自绘弹窗保证"删除前二次确认"稳定可见。
 */
"use client";

import { useEffect } from "react";
import { AlertTriangle } from "lucide-react";

interface ConfirmDialogProps {
  /** 是否显示 */
  open: boolean;
  /** 标题 */
  title: string;
  /** 说明文字 */
  description?: string;
  /** 确认按钮文案 */
  confirmText?: string;
  /** 取消按钮文案 */
  cancelText?: string;
  /** 点击确认 */
  onConfirm: () => void;
  /** 点击取消 / 遮罩 / 按 Esc */
  onCancel: () => void;
}

export function ConfirmDialog({
  open,
  title,
  description,
  confirmText = "确定删除",
  cancelText = "取消",
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  // Esc 关闭
  useEffect(() => {
    if (!open) return;
    const handler = (e: KeyboardEvent) => {
      if (e.key === "Escape") onCancel();
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [open, onCancel]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center p-4">
      {/* 遮罩：点击取消 */}
      <div className="absolute inset-0 bg-[var(--color-onyx)]/70" onClick={onCancel} />

      {/* 弹窗主体 */}
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className="relative w-full max-w-md bg-[var(--color-accent)] p-7 text-[var(--color-onyx)] shadow-[10px_10px_0_var(--color-primary)]"
      >
        <AlertTriangle className="h-10 w-10" />
        <h3 className="mt-3 font-display text-4xl font-black leading-tight">{title}</h3>
        {description && (
          <p className="mt-3 leading-relaxed text-[var(--color-onyx)]/75">{description}</p>
        )}

        <div className="mt-8 flex flex-wrap justify-end gap-3">
          <button
            type="button"
            onClick={onCancel}
            className="rounded-full border-4 border-[var(--color-onyx)] px-5 py-2 font-black transition-transform hover:-translate-y-0.5"
          >
            {cancelText}
          </button>
          <button
            type="button"
            onClick={onConfirm}
            className="rounded-full bg-[var(--color-onyx)] px-5 py-2 font-black text-[#f3efe5] transition-transform hover:-translate-y-0.5"
          >
            {confirmText}
          </button>
        </div>
      </div>
    </div>
  );
}
